"""The one connected Instagram account: login (password, 2FA, email/SMS challenge, or session id),
session persistence, and every read/write the dashboard and the MCP server use.

Uses instagrapi (github.com/subzeroid/instagrapi, MIT), which talks to Instagram's private
mobile API. No Meta developer app or Graph API is involved.
"""
import json
import threading
import time
from pathlib import Path
from typing import Any

from . import config, pacing, store

if config.FAKE_IG:
    from .fake import FakeClient as Client, exc
else:
    from instagrapi import Client
    import instagrapi.exceptions as exc

# Errors that mean Instagram is unhappy with the volume: stop automatic actions for a while.
SLOW_DOWN = (exc.FeedbackRequired, exc.PleaseWaitFewMinutes, exc.RateLimitError, exc.ClientThrottledError)
PAUSE_SECONDS = 6 * 3600


def _plain(v: Any) -> Any:
    if hasattr(v, "model_dump"):
        return _plain(v.model_dump())
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_plain(x) for x in v]
    if hasattr(v, "isoformat"):
        return v.isoformat()
    if isinstance(v, (str, int, float, bool)) or v is None:
        return v
    return str(v)


class Account:
    def __init__(self) -> None:
        self.lock = threading.RLock()       # instagrapi's client is not thread safe
        self.cl: Any = None
        self.status = "disconnected"        # disconnected | connecting | need_code | need_2fa | connected | expired | error
        self.message = ""
        self.username = ""
        self.profile: dict = {}
        self.paused_until = 0
        self._pending: dict = {}
        self._code: str | None = None
        self._code_event = threading.Event()

    # ---- state ------------------------------------------------------------
    def state(self) -> dict:
        return {
            "status": self.status,
            "message": self.message,
            "username": self.username,
            "profile": self.profile,
            "paused_until": self.paused_until if self.paused_until > time.time() else 0,
            "remembers_password": bool(store.get_secret("password")),
            "proxy": bool(store.get_secret("proxy")),
        }

    def _set(self, status: str, message: str = "") -> None:
        self.status, self.message = status, message

    def _new_client(self) -> Any:
        cl = Client()
        cl.delay_range = [2, 6]  # random pause between every request instagrapi makes
        try:
            cl.set_locale("en_IN")
            cl.set_country("IN")
            cl.set_country_code(91)
            cl.set_timezone_offset(19800)
        except Exception:
            pass
        proxy = store.get_secret("proxy")
        if proxy:
            cl.set_proxy(proxy)
        cl.challenge_code_handler = self._challenge_code
        return cl

    def _challenge_code(self, username: str, choice: Any) -> str:
        """instagrapi calls this when Instagram emails or texts a security code. Wait for it from the dashboard."""
        where = getattr(choice, "name", str(choice)).lower()
        self._code, self._code_event = None, threading.Event()
        self._set("need_code", f"Instagram sent a security code by {where}. Enter it below within 5 minutes.")
        self._code_event.wait(300)
        code, self._code = self._code, None
        if not code:
            self._set("error", "No code was entered in time. Try connecting again.")
            return ""
        self._set("connecting", "Checking the code...")
        return code

    def _save_session(self, password: str | None, remember: bool) -> None:
        store.put_secret("session", json.dumps(self.cl.get_settings()))
        store.x("insert into kv(k,v) values('username',?) on conflict(k) do update set v=excluded.v", (self.username,))
        if password and remember:
            store.put_secret("password", password)

    def _after_login(self, password: str | None, remember: bool) -> None:
        self._save_session(password, remember)
        self._set("connected", "")
        self._pending = {}
        try:
            self.refresh_profile()
        except Exception:
            pass
        store.log("login", True, f"Connected @{self.username}")

    # ---- connect ----------------------------------------------------------
    def connect_password(self, username: str, password: str, remember: bool) -> None:
        username = username.strip().lstrip("@")
        if self.status in ("connecting", "need_code"):
            raise ValueError("A login is already in progress.")
        self._set("connecting", "Signing in to Instagram...")
        self.username = username
        threading.Thread(target=self._login_thread, args=(username, password, remember, ""), daemon=True).start()

    def _login_thread(self, username: str, password: str, remember: bool, code: str) -> None:
        with self.lock:
            try:
                if not self.cl or not code:
                    self.cl = self._new_client()
                    old = store.get_secret("session")
                    if old and store.q("select v from kv where k='username'") and \
                            store.q("select v from kv where k='username'")[0]["v"] == username:
                        self.cl.set_settings(json.loads(old))  # same device id as last time looks less suspicious
                self.cl.login(username, password, verification_code=code)
                self.username = username
                self._after_login(password, remember)
            except exc.TwoFactorRequired:
                self._pending = {"username": username, "password": password, "remember": remember}
                self._set("need_2fa", "Enter the 6-digit code from your authenticator app or SMS.")
            except exc.BadPassword:
                self._set("error", "Instagram says the password is wrong. If it is right, open Instagram on your phone, "
                                   "approve the login (\"This was me\"), then try again.")
                store.log("login", False, "Wrong password or blocked login")
            except exc.ChallengeRequired as e:
                if self.status != "error":
                    self._set("error", "Instagram wants you to confirm this login. Open the Instagram app, tap "
                                       "\"This was me\", then connect again. Using a session id also avoids this.")
                store.log("login", False, f"Challenge: {e}")
            except Exception as e:  # noqa: BLE001
                self._set("error", f"Login failed: {e}")
                store.log("login", False, f"Login failed: {e}")

    def submit_code(self, code: str) -> None:
        code = "".join(ch for ch in code if ch.isdigit())
        if not code:
            raise ValueError("Enter the code.")
        if self.status == "need_code":
            self._code = code
            self._code_event.set()
        elif self.status == "need_2fa" and self._pending:
            p = self._pending
            self._set("connecting", "Checking the code...")
            threading.Thread(target=self._login_thread, args=(p["username"], p["password"], p["remember"], code),
                             daemon=True).start()
        else:
            raise ValueError("No code is being asked for right now.")

    def connect_sessionid(self, sessionid: str) -> None:
        sessionid = sessionid.strip().strip('"')
        if len(sessionid) < 20:
            raise ValueError("That does not look like a sessionid cookie.")
        with self.lock:
            self._set("connecting", "Checking the session...")
            try:
                self.cl = self._new_client()
                self.cl.login_by_sessionid(sessionid)
                self.username = self.cl.username or self.cl.account_info().username
                self._after_login(None, False)
            except Exception as e:  # noqa: BLE001
                self._set("error", f"That session did not work: {e}")
                store.log("login", False, f"Session id login failed: {e}")
                raise ValueError(self.message) from e

    def disconnect(self) -> None:
        with self.lock:
            if self.cl and not config.FAKE_IG:
                try:
                    self.cl.logout()
                except Exception:
                    pass
            self.cl = None
            store.put_secret("session", None)
            store.put_secret("password", None)
            self.profile = {}
            self._set("disconnected", "")
            store.log("login", True, f"Disconnected @{self.username}")

    def restore(self) -> None:
        """On start: reuse the saved session so the account does not log in again (fresh logins look suspicious)."""
        raw = store.get_secret("session")
        row = store.q("select v from kv where k='username'")
        if not raw or not row:
            return
        self.username = row[0]["v"]
        with self.lock:
            try:
                self.cl = self._new_client()
                self.cl.set_settings(json.loads(raw))
                self.cl.username = self.username
                self.refresh_profile()
                self._set("connected", "")
            except Exception as e:  # noqa: BLE001
                if not self._relogin():
                    self._set("expired", f"The saved Instagram session stopped working ({e}). Connect again.")

    def _relogin(self) -> bool:
        password = store.get_secret("password")
        if not password or not self.username:
            return False
        try:
            self.cl = self._new_client()
            raw = store.get_secret("session")
            if raw:
                self.cl.set_settings(json.loads(raw))
            self.cl.login(self.username, password, relogin=True)
            self._save_session(None, False)
            self._set("connected", "")
            store.log("login", True, "Signed in again with the saved password")
            return True
        except Exception as e:  # noqa: BLE001
            store.log("login", False, f"Automatic sign-in failed: {e}")
            return False

    # ---- guarded calls ----------------------------------------------------
    def call(self, fn_name: str, *args, **kw) -> Any:
        if self.status != "connected" or not self.cl:
            raise RuntimeError("Instagram is not connected. Open the dashboard and connect it first.")
        with self.lock:
            try:
                return getattr(self.cl, fn_name)(*args, **kw)
            except (exc.LoginRequired, exc.ClientLoginRequired):
                if self._relogin():
                    return getattr(self.cl, fn_name)(*args, **kw)
                self._set("expired", "Instagram signed this session out. Connect again.")
                raise RuntimeError(self.message)
            except SLOW_DOWN as e:
                self.paused_until = int(time.time()) + PAUSE_SECONDS
                store.log("system", False, f"Instagram asked to slow down ({type(e).__name__}). "
                                           "Automatic actions are paused for 6 hours.")
                raise RuntimeError("Instagram asked to slow down. Automatic actions are paused for 6 hours.") from e
            except exc.ChallengeRequired as e:
                self._set("expired", "Instagram wants you to confirm it is you. Open the Instagram app, then connect again.")
                raise RuntimeError(self.message) from e

    def paused(self) -> bool:
        return self.paused_until > time.time()

    # ---- reads ------------------------------------------------------------
    def refresh_profile(self) -> dict:
        get = self.call if self.status == "connected" else (lambda name, *a: getattr(self.cl, name)(*a))
        info = get("account_info")
        u = get("user_info", str(info.pk))
        self.profile = {
            "pk": str(info.pk),
            "username": info.username,
            "full_name": getattr(info, "full_name", ""),
            "pic": str(getattr(info, "profile_pic_url", "") or ""),
            "followers": getattr(u, "follower_count", None),
            "following": getattr(u, "following_count", None),
            "posts": getattr(u, "media_count", None),
            "bio": getattr(info, "biography", ""),
        }
        self.username = info.username
        return self.profile

    def my_pk(self) -> str:
        if not self.profile.get("pk"):
            self.refresh_profile()
        return self.profile["pk"]

    def recent_posts(self, amount: int = 12) -> list[dict]:
        medias = self.call("user_medias", self.my_pk(), amount)
        return [{
            "id": m.id, "pk": str(m.pk), "code": m.code, "type": m.media_type, "product": m.product_type,
            "caption": (m.caption_text or "")[:300], "likes": m.like_count, "comments": m.comment_count,
            "taken_at": _plain(m.taken_at), "thumb": str(m.thumbnail_url or ""),
            "url": f"https://www.instagram.com/p/{m.code}/",
        } for m in medias]

    def comments(self, media_id: str, amount: int = 30) -> list[dict]:
        return [{
            "pk": str(c.pk), "text": c.text, "user": c.user.username, "user_pk": str(c.user.pk),
            "at": _plain(c.created_at_utc), "replied_to": c.replied_to_comment_id,
        } for c in self.call("media_comments", media_id, amount)]

    def inbox(self, amount: int = 20, unread: bool = False) -> list[dict]:
        threads = self.call("direct_threads", amount, "unread" if unread else None)
        me = self.my_pk()
        out = []
        for t in threads:
            last = t.messages[0] if t.messages else None
            out.append({
                "id": str(t.id), "title": t.thread_title or ", ".join(u.username for u in t.users),
                "users": [u.username for u in t.users],
                "last": (last.text or f"[{last.item_type}]") if last else "",
                "last_from_me": bool(last and str(last.user_id) == me),
                "last_id": str(last.id) if last else "",
                "last_at": _plain(last.timestamp) if last else None,
                "at": _plain(t.last_activity_at),
            })
        return out

    def thread(self, thread_id: str, amount: int = 30) -> list[dict]:
        me = self.my_pk()
        msgs = self.call("direct_messages", int(thread_id), amount)
        return [{
            "id": str(m.id), "text": m.text or f"[{m.item_type}]", "from_me": str(m.user_id) == me,
            "at": _plain(m.timestamp),
        } for m in reversed(msgs)]

    # ---- writes (every one goes through pacing) ---------------------------
    def reply_comment(self, media_id: str, comment_pk: str | None, text: str, manual: bool) -> dict:
        text = text.strip()
        if not text:
            raise ValueError("Write a reply first.")
        pacing.wait_turn("comment", manual)
        if not manual:
            pacing.typing_pause(text)
        try:
            c = self.call("media_comment", media_id, text, int(comment_pk) if comment_pk else None)
        except Exception as e:
            store.log("comment", False, f"Reply failed: {e}")
            raise
        store.log("comment", True, f"Replied on {media_id}: {text[:120]}")
        return {"pk": str(c.pk), "text": c.text}

    def send_dm(self, text: str, thread_id: str | None = None, username: str | None = None,
                user_pk: str | None = None, manual: bool = True) -> dict:
        text = text.strip()
        if not text:
            raise ValueError("Write a message first.")
        if not (thread_id or username or user_pk):
            raise ValueError("Say who the message is for.")
        pacing.wait_turn("dm", manual)
        if not manual:
            pacing.typing_pause(text)
        try:
            if thread_id:
                m = self.call("direct_send", text, [], [int(thread_id)])
            else:
                pk = user_pk or self.call("user_id_from_username", username.lstrip("@"))
                m = self.call("direct_send", text, [int(pk)])
        except Exception as e:
            store.log("dm", False, f"DM failed: {e}")
            raise
        store.log("dm", True, f"DM to {thread_id or username or user_pk}: {text[:120]}")
        return {"id": str(m.id), "thread_id": str(m.thread_id)}

    def publish(self, kind: str, files: list[str], caption: str) -> dict:
        paths = [config.MEDIA_DIR / f for f in files]
        for p in paths:
            if not p.is_file():
                raise ValueError(f"File {p.name} is missing.")
        cap_kind = "story" if kind == "story" else "post"
        pacing.check_cap(cap_kind)
        if kind == "photo":
            m = self.call("photo_upload", paths[0], caption)
        elif kind == "album":
            if len(paths) < 2:
                raise ValueError("A carousel needs 2 to 10 files.")
            m = self.call("album_upload", paths[:10], caption)
        elif kind == "reel":
            m = self.call("clip_upload", paths[0], caption)
        elif kind == "story":
            if paths[0].suffix.lower() in (".mp4", ".mov"):
                m = self.call("video_upload_to_story", paths[0])
            else:
                m = self.call("photo_upload_to_story", paths[0])
        else:
            raise ValueError("Unknown post type.")
        code = getattr(m, "code", "") or ""
        store.log(cap_kind, True, f"Posted {kind} {code}".strip())
        return {"code": code, "url": f"https://www.instagram.com/p/{code}/" if code else ""}


account = Account()


def media_path(name: str) -> Path:
    return config.MEDIA_DIR / name
