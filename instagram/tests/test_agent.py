"""End-to-end tests against a fake Instagram (IG_FAKE=1). Run from instagram/:  python -m pytest -q tests"""
import io
import os
import tempfile
import time

os.environ.update(IG_FAKE="1", IG_DATA_DIR=tempfile.mkdtemp(), IG_DASH_PASSWORD="dash-password-123",
                  IG_MCP_TOKEN="t" * 32, IG_SECRET="s" * 32, IG_TZ="UTC")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

from app import fake, pacing, store, worker  # noqa: E402
from app.account import account  # noqa: E402
from app.main import app  # noqa: E402

H = {"x-ig": "1"}


@pytest.fixture(scope="module")
def c():
    pacing.wait_turn.__defaults__ = (False, lambda s: None)  # no real sleeping in tests
    pacing.typing_pause.__defaults__ = (lambda s: None,)
    with TestClient(app) as client:
        yield client


def wait_status(want, t=5):
    end = time.time() + t
    while time.time() < end and account.status != want:
        time.sleep(0.05)
    assert account.status == want, (account.status, account.message)


def login(c):
    r = c.post("/api/login", json={"password": "dash-password-123"})
    assert r.status_code == 200


def test_dashboard_needs_login(c):
    assert c.get("/api/state").status_code == 401
    assert c.post("/api/login", json={"password": "nope"}).status_code == 401
    login(c)
    assert c.get("/api/state").status_code == 200
    # mutating calls need the custom header (CSRF guard)
    assert c.post("/api/disconnect").status_code == 403


def test_mcp_needs_token(c):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}}
    hdr = {"accept": "application/json, text/event-stream", "content-type": "application/json"}
    assert c.post("/mcp", json=body, headers=hdr).status_code == 401
    assert c.post("/mcp/wrong-token-wrong-token-wrong", json=body, headers=hdr).status_code == 401
    init = {"jsonrpc": "2.0", "id": 0, "method": "initialize",
            "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}
    r = c.post("/mcp", json=init, headers={**hdr, "authorization": "Bearer " + "t" * 32})
    assert r.status_code == 200, r.text
    r = c.post("/mcp/" + "t" * 32, json=body, headers=hdr)
    assert r.status_code == 200, r.text
    names = {t["name"] for t in r.json()["result"]["tools"]}
    assert {"instagram_publish", "instagram_send_dm", "humanize_text", "caption_check"} <= names
    r = c.post("/mcp/" + "t" * 32, json={"jsonrpc": "2.0", "id": 2, "method": "prompts/list", "params": {}}, headers=hdr)
    assert "ig-reel" in {p["name"] for p in r.json()["result"]["prompts"]}


def test_connect_with_2fa_and_challenge(c):
    login(c)
    r = c.post("/api/connect/password", json={"username": "bitechez", "password": "wrong"}, headers=H)
    assert r.status_code == 200
    wait_status("error")
    c.post("/api/connect/password", json={"username": "bitechez", "password": "needs2fa", "remember": False}, headers=H)
    wait_status("need_2fa")
    c.post("/api/connect/code", json={"code": "111 222"}, headers=H)
    wait_status("connected")
    assert fake.STATE["logins"][-1] == ("bitechez", "111222")
    c.post("/api/disconnect", headers=H)
    c.post("/api/connect/password", json={"username": "bitechez", "password": "challenge", "remember": True}, headers=H)
    wait_status("need_code")
    c.post("/api/connect/code", json={"code": "123456"}, headers=H)
    wait_status("connected")
    st = c.get("/api/state").json()
    assert st["account"]["remembers_password"] is True
    # secrets are encrypted at rest
    raw = store.q("select v from kv where k='secret:password'")[0]["v"]
    assert "challenge" not in raw


def test_post_queue_and_publish(c):
    login(c)
    buf = io.BytesIO()
    Image.new("RGB", (1200, 2000), "green").save(buf, "PNG")
    up = c.post("/api/media", files={"file": ("dish.png", buf.getvalue(), "image/png")}, headers=H).json()
    assert up["name"].endswith(".jpg")
    with Image.open(store.config.MEDIA_DIR / up["name"]) as im:
        assert im.width == 1080 and abs(im.width / im.height - 0.8) < 0.01
    r = c.post("/api/queue", json={"kind": "photo", "files": [up["name"]], "caption": "Biryani day"}, headers=H)
    assert r.status_code == 200, r.text
    worker.tick_posts()
    q = c.get("/api/queue").json()
    assert q[0]["status"] == "done" and q[0]["code"] == "NEWPOST"
    assert fake.STATE["uploads"][-1][2] == "Biryani day"
    # bad input is refused
    assert c.post("/api/queue", json={"kind": "album", "files": [up["name"]]}, headers=H).status_code == 400
    assert c.post("/api/queue", json={"kind": "photo", "files": ["../etc/passwd"]}, headers=H).status_code == 400


def test_daily_cap(c):
    login(c)
    c.post("/api/settings", json={"cap_dm": 1}, headers=H)
    assert c.post("/api/dm", json={"text": "hi", "username": "someone"}, headers=H).status_code == 200
    r = c.post("/api/dm", json={"text": "hi again", "username": "someone"}, headers=H)
    assert r.status_code == 429
    c.post("/api/settings", json={"cap_dm": 25}, headers=H)


def test_auto_replies_only_new_and_matching(c):
    login(c)
    from datetime import datetime, timedelta, timezone
    old = datetime.now(timezone.utc) - timedelta(days=1)
    fake.add_comment("111_1", "old_fan", "price please", when=old)
    c.post("/api/settings", json={"active_from": 0, "active_to": 24}, headers=H)
    c.post("/api/rules", json={"scope": "comment", "keywords": "price, menu", "reply": "Sent it to you, {name}!",
                               "dm": "Hi {name}, menu: bitechez.com"}, headers=H)
    c.post("/api/rules", json={"scope": "dm", "keywords": "hours", "reply": "We are open 11 to 11."}, headers=H)
    c.post("/api/settings", json={"auto_comments": True, "auto_dms": True}, headers=H)
    time.sleep(1.1)
    fake.add_comment("111_1", "new_fan", "What's the PRICE?")
    fake.add_comment("111_1", "other", "looks tasty")
    fake.add_dm(55, "guest", "what are your hours")
    fake.add_dm(56, "guest2", "hello")
    sent_before = len(fake.STATE["sent"])
    done = worker.tick_replies()
    sent = fake.STATE["sent"][sent_before:]
    assert done == {"comments": 1, "dms": 2}, (done, sent)
    assert ("comment", "111_1", "@new_fan Sent it to you, @new_fan!") in [s[:3] for s in sent]
    assert any(s[0] == "dm" and s[3] == "Hi new_fan, menu: bitechez.com" for s in sent)
    assert any(s[0] == "dm" and s[2] == [55] and s[3] == "We are open 11 to 11." for s in sent)
    # second pass answers nothing again
    n = len(fake.STATE["sent"])
    assert worker.tick_replies() == {"comments": 0, "dms": 0}
    assert len(fake.STATE["sent"]) == n


def test_skill_tools(c):
    login(c)
    r = c.post("/api/tools/humanize", json={"text": "This is a game-changer — let's delve in"}, headers=H).json()
    assert "—" not in r["text"] and "game-changer" not in r["text"]
    r = c.post("/api/tools/caption", json={"text": "Fresh biryani at 7pm"}, headers=H).json()
    assert any(x["check"] == "LENGTH" for x in r["checks"])
    r = c.post("/api/tools/hook", json={"text": "I lost 40 customers in one week"}, headers=H).json()
    assert r["score"] > 50


def test_static_dashboard(c):
    r = c.get("/")
    assert r.status_code == 200 and "BiteChez Instagram" in r.text
    assert c.get("/static/app.js").status_code == 200
