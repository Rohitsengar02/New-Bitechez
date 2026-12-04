"""In-memory stand-in for instagrapi's Client, used only by tests (IG_FAKE=1)."""
import itertools
import types
from datetime import datetime, timezone


class _E(Exception):
    pass


exc = types.SimpleNamespace(**{n: type(n, (_E,), {}) for n in (
    "FeedbackRequired", "PleaseWaitFewMinutes", "RateLimitError", "ClientThrottledError", "LoginRequired",
    "ClientLoginRequired", "ChallengeRequired", "TwoFactorRequired", "BadPassword")})

NS = types.SimpleNamespace
_ids = itertools.count(1000)
STATE = {"comments": {}, "threads": {}, "sent": [], "uploads": [], "logins": []}


def reset() -> None:
    STATE.update(comments={}, threads={}, sent=[], uploads=[], logins=[])


def _user(pk, name):
    return NS(pk=pk, username=name, full_name=name.title(), profile_pic_url="", biography="",
              follower_count=10, following_count=5, media_count=1)


ME = _user(1, "bitechez_test")


class FakeClient:
    def __init__(self):
        self.username = None
        self.settings = {"uuids": {"phone_id": "x"}}
        self.delay_range = None
        self.challenge_code_handler = None

    def __getattr__(self, name):
        if name.startswith("set_"):
            return lambda *a, **k: True
        raise AttributeError(name)

    def login(self, username, password, relogin=False, verification_code=""):
        STATE["logins"].append((username, verification_code))
        if password == "wrong":
            raise exc.BadPassword("bad")
        if password == "needs2fa" and not verification_code:
            raise exc.TwoFactorRequired("2fa")
        if password == "challenge":
            code = self.challenge_code_handler(username, NS(name="EMAIL"))
            if code != "123456":
                raise exc.ChallengeRequired("challenge")
        self.username = username
        return True

    def login_by_sessionid(self, sid):
        self.username = "bitechez_test"
        return True

    def get_settings(self):
        return self.settings

    def set_settings(self, s):
        self.settings = s
        return True

    def account_info(self):
        return ME

    def user_info(self, pk):
        return ME

    def user_medias(self, pk, amount):
        return [NS(id="111_1", pk=111, code="ABC", media_type=1, product_type="feed", caption_text="hello",
                   like_count=3, comment_count=len(STATE["comments"].get("111_1", [])),
                   taken_at=datetime.now(timezone.utc), thumbnail_url="")]

    def media_comments(self, media_id, amount):
        return list(STATE["comments"].get(media_id, []))

    def media_comment(self, media_id, text, replied_to_comment_id=None):
        c = NS(pk=next(_ids), text=text, user=ME, created_at_utc=datetime.now(timezone.utc),
               replied_to_comment_id=replied_to_comment_id)
        STATE["sent"].append(("comment", media_id, text, replied_to_comment_id))
        return c

    def direct_threads(self, amount, selected_filter=None):
        return list(STATE["threads"].values())

    def direct_messages(self, thread_id, amount):
        t = STATE["threads"].get(str(thread_id))
        return t.messages if t else []

    def direct_send(self, text, user_ids=(), thread_ids=()):
        STATE["sent"].append(("dm", list(user_ids), list(thread_ids), text))
        return NS(id=next(_ids), thread_id=(thread_ids or [9])[0])

    def user_id_from_username(self, name):
        return "77"

    def photo_upload(self, path, caption):
        STATE["uploads"].append(("photo", str(path), caption))
        return NS(code="NEWPOST")

    album_upload = clip_upload = photo_upload

    def photo_upload_to_story(self, path):
        STATE["uploads"].append(("story", str(path), ""))
        return NS(code="")

    video_upload_to_story = photo_upload_to_story

    def logout(self):
        return True


def add_comment(media_id, user, text, when=None):
    c = NS(pk=next(_ids), text=text, user=_user(next(_ids), user),
           created_at_utc=when or datetime.now(timezone.utc), replied_to_comment_id=None)
    STATE["comments"].setdefault(media_id, []).append(c)
    return c


def add_dm(thread_id, user, text, when=None):
    u = _user(next(_ids), user)
    m = NS(id=next(_ids), user_id=u.pk, text=text, item_type="text", timestamp=when or datetime.now(timezone.utc),
           thread_id=thread_id)
    STATE["threads"][str(thread_id)] = NS(id=thread_id, thread_title="", users=[u], messages=[m],
                                         last_activity_at=m.timestamp)
    return m
