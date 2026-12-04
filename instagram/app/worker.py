"""Background worker: publishes scheduled posts and answers new comments and DMs by your rules."""
import json
import random
import re
import threading
import time
from datetime import datetime

from . import pacing, store
from .account import account

_wake = threading.Event()
_stop = threading.Event()
_next_poll = 0.0
state = {"last_tick": 0, "last_poll": 0, "next_poll": 0, "running": False}


def poke() -> None:
    _wake.set()


def _ts(v) -> float:
    if v is None:
        return 0
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0


def match_rule(scope: str, text: str) -> dict | None:
    text_l = (text or "").lower()
    for r in store.q("select * from rules where scope=? and enabled=1 order by id", (scope,)):
        words = [w.strip().lower() for w in r["keywords"].split(",") if w.strip()]
        for w in words:
            if w == "*" or re.search(r"(?<![\w])" + re.escape(w) + r"(?![\w])", text_l):
                return r
    return None


def pick_reply(template: str, name: str) -> str:
    variants = [v.strip() for v in re.split(r"\n\s*---\s*\n", template) if v.strip()]
    return random.choice(variants).replace("{name}", name) if variants else ""


# ---- scheduled posts -----------------------------------------------------

def tick_posts() -> None:
    due = store.q("select * from posts where status='queued' and run_at<=? order by run_at limit 1", (int(time.time()),))
    if not due or account.status != "connected":
        return
    p = due[0]
    kind = "story" if p["kind"] == "story" else "post"
    try:
        pacing.check_cap(kind)
    except pacing.CapReached as e:
        tomorrow = pacing.day_start() + 86400 + random.randint(600, 3600)
        store.x("update posts set run_at=?, error=? where id=?", (tomorrow, f"Moved to tomorrow: {e}", p["id"]))
        return
    store.x("update posts set status='posting', error=null where id=?", (p["id"],))
    try:
        pacing.wait_turn(kind, manual=True)
        res = account.publish(p["kind"], json.loads(p["files"]), p["caption"])
        store.x("update posts set status='done', code=? where id=?", (res["code"], p["id"]))
    except Exception as e:  # noqa: BLE001
        store.x("update posts set status='failed', error=? where id=?", (str(e)[:400], p["id"]))
        store.log(kind, False, f"Scheduled {p['kind']} #{p['id']} failed: {e}")


# ---- auto replies --------------------------------------------------------

def tick_replies() -> dict:
    s = store.get_settings()
    done = {"comments": 0, "dms": 0}
    if account.status != "connected" or account.paused() or not pacing.in_active_hours():
        return done
    since = s["auto_since"]
    me = account.my_pk()
    try:
        if s["auto_comments"]:
            for m in account.recent_posts(s["posts_to_watch"]):
                if not m["comments"]:
                    continue
                for c in account.comments(m["id"], 30):
                    key = "c:" + c["pk"]
                    if c["user_pk"] == me or c["replied_to"] or store.is_handled(key) or _ts(c["at"]) < since:
                        continue
                    store.mark_handled(key)
                    rule = match_rule("comment", c["text"])
                    if not rule:
                        continue
                    reply = pick_reply(rule["reply"], "@" + c["user"])
                    if reply:
                        if not reply.startswith("@" + c["user"]):
                            reply = f"@{c['user']} {reply}"
                        account.reply_comment(m["id"], c["pk"], reply, manual=False)
                        done["comments"] += 1
                    if rule["dm"].strip():
                        account.send_dm(pick_reply(rule["dm"], c["user"]), user_pk=c["user_pk"], manual=False)
                        done["dms"] += 1
                    store.x("update rules set hits=hits+1 where id=?", (rule["id"],))
        if s["auto_dms"]:
            for t in account.inbox(15):
                key = "m:" + t["last_id"]
                if t["last_from_me"] or not t["last_id"] or store.is_handled(key) or _ts(t["last_at"]) < since:
                    continue
                store.mark_handled(key)
                rule = match_rule("dm", t["last"])
                if not rule:
                    continue
                name = t["users"][0] if t["users"] else ""
                account.send_dm(pick_reply(rule["reply"], name), thread_id=t["id"], manual=False)
                store.x("update rules set hits=hits+1 where id=?", (rule["id"],))
                done["dms"] += 1
    except pacing.CapReached as e:
        store.log("system", False, str(e))
    except Exception as e:  # noqa: BLE001
        store.log("system", False, f"Auto-reply check stopped: {e}")
    return done


def _loop() -> None:
    global _next_poll
    state["running"] = True
    while not _stop.is_set():
        state["last_tick"] = int(time.time())
        try:
            tick_posts()
            if time.time() >= _next_poll:
                s = store.get_settings()
                if s["auto_comments"] or s["auto_dms"]:
                    tick_replies()
                    state["last_poll"] = int(time.time())
                _next_poll = time.time() + random.uniform(s["poll_min"], s["poll_max"]) * 60
                state["next_poll"] = int(_next_poll)
        except Exception as e:  # noqa: BLE001
            store.log("system", False, f"Worker error: {e}")
        _wake.wait(30)
        _wake.clear()
    state["running"] = False


def start() -> None:
    threading.Thread(target=_loop, daemon=True, name="ig-worker").start()


def stop() -> None:
    _stop.set()
    _wake.set()
