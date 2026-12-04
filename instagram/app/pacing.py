"""Human-like pacing: daily caps per action, random gaps between actions, and active hours.

Unofficial automation breaks Instagram's terms. Slow, irregular, low-volume activity is the
only thing that keeps an account from being flagged, so every write goes through here.
"""
import random
import threading
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from . import config, store

CAP_KEY = {"post": "cap_post", "story": "cap_story", "comment": "cap_comment", "dm": "cap_dm"}
_last_action = 0.0
_lock = threading.Lock()


class CapReached(Exception):
    pass


def now_local() -> datetime:
    return datetime.now(ZoneInfo(config.TZ))


def day_start() -> int:
    n = now_local()
    return int(n.replace(hour=0, minute=0, second=0, microsecond=0).timestamp())


def used_today(kind: str) -> int:
    return store.q("select count(*) n from log where kind=? and ok=1 and at>=?", (kind, day_start()))[0]["n"]


def usage() -> dict:
    s = store.get_settings()
    return {k: {"used": used_today(k), "cap": s[c]} for k, c in CAP_KEY.items()}


def in_active_hours() -> bool:
    s = store.get_settings()
    h = now_local().hour
    return s["active_from"] <= h < s["active_to"]


def check_cap(kind: str) -> None:
    s = store.get_settings()
    cap = s[CAP_KEY[kind]]
    if used_today(kind) >= cap:
        raise CapReached(f"Daily limit for {kind} reached ({cap}). It resets at midnight. Change it under Safety.")


def wait_turn(kind: str, manual: bool = False, sleep=time.sleep) -> None:
    """Block until it is polite to act again. Manual actions (you clicked a button) wait less."""
    global _last_action
    check_cap(kind)
    s = store.get_settings()
    with _lock:
        gap = random.uniform(6, 14) if manual else random.uniform(s["gap_min"], s["gap_max"])
        wait = _last_action + gap - time.time()
        if wait > 0:
            sleep(wait)
        _last_action = time.time()


def typing_pause(text: str, sleep=time.sleep) -> None:
    """Roughly the time a person takes to type a short reply."""
    sleep(min(12.0, 1.5 + len(text) * random.uniform(0.04, 0.09)))
