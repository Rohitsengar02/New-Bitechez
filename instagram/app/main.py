"""BiteChez Instagram agent: dashboard + JSON API + MCP server, one process. Runs at mcp.<your domain>."""
import contextlib
import hashlib
import hmac
import threading
import time
from pathlib import Path

from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, media, pacing, skills, store, worker
from .account import account
from .mcp_server import mcp

STATIC = Path(__file__).resolve().parent / "static"
COOKIE = "ig_dash"
SESSION_DAYS = 30
_fails: dict[str, list[float]] = {}


# ---- auth -----------------------------------------------------------------

def _sign(exp: int) -> str:
    return hmac.new(("dash:" + config.SECRET + config.DASH_PASSWORD).encode(), str(exp).encode(), hashlib.sha256).hexdigest()


def _valid_cookie(v: str | None) -> bool:
    if not v or "." not in v:
        return False
    exp, sig = v.split(".", 1)
    return exp.isdigit() and int(exp) > time.time() and hmac.compare_digest(sig, _sign(int(exp)))


def _ip(req: Request) -> str:
    fwd = req.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (req.client.host if req.client else "?")


def authed(req: Request) -> None:
    if not _valid_cookie(req.cookies.get(COOKIE)):
        raise HTTPException(401, "Sign in first.")
    # Every dashboard call sends this header; a form on another site cannot, which blocks CSRF.
    if req.method != "GET" and req.headers.get("x-ig") != "1":
        raise HTTPException(403, "Missing request header.")


class MCPAuth:
    """Bearer token for /mcp. Clients that cannot send headers (claude.ai connectors) use /mcp/<token>."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and (scope["path"] == "/mcp" or scope["path"].startswith("/mcp/")):
            token = ""
            for k, v in scope.get("headers", []):
                if k == b"authorization" and v.lower().startswith(b"bearer "):
                    token = v[7:].decode().strip()
            rest = scope["path"][len("/mcp/"):].strip("/")
            if rest:
                token = rest
                scope = dict(scope, path="/mcp", raw_path=b"/mcp")
            if not config.MCP_TOKEN or not hmac.compare_digest(token.encode(), config.MCP_TOKEN.encode()):
                res = JSONResponse({"error": "invalid or missing token"}, status_code=401,
                                   headers={"www-authenticate": "Bearer"})
                return await res(scope, receive, send)
        return await self.app(scope, receive, send)


# ---- app ------------------------------------------------------------------

@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI):
    store.db()
    threading.Thread(target=account.restore, daemon=True).start()
    if not config.FAKE_IG:
        worker.start()
    async with mcp.session_manager.run():
        yield
    worker.stop()


app = FastAPI(title="BiteChez Instagram", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
for route in mcp.streamable_http_app().routes:
    app.router.routes.append(route)
app.add_middleware(MCPAuth)


@app.exception_handler(ValueError)
async def _bad(_req, e: ValueError):
    return JSONResponse({"detail": str(e)}, status_code=400)


@app.exception_handler(RuntimeError)
async def _fail(_req, e: RuntimeError):
    return JSONResponse({"detail": str(e)}, status_code=409)


@app.exception_handler(pacing.CapReached)
async def _cap(_req, e: pacing.CapReached):
    return JSONResponse({"detail": str(e)}, status_code=429)


@app.middleware("http")
async def _headers(req: Request, call_next):
    res = await call_next(req)
    res.headers.setdefault("x-frame-options", "DENY")
    res.headers.setdefault("x-content-type-options", "nosniff")
    res.headers.setdefault("referrer-policy", "same-origin")
    if req.url.path.startswith("/api/"):
        res.headers["cache-control"] = "no-store"
    return res


@app.get("/api/health")
def health():
    return {"ok": True, "config_missing": config.check()}


class LoginIn(BaseModel):
    password: str


@app.post("/api/login")
def login(body: LoginIn, req: Request, res: Response):
    if config.check():
        raise HTTPException(503, "The server is missing settings: " + ", ".join(config.check()))
    ip = _ip(req)
    recent = [t for t in _fails.get(ip, []) if t > time.time() - 900]
    if len(recent) >= 5:
        raise HTTPException(429, "Too many wrong passwords. Wait 15 minutes.")
    if not hmac.compare_digest(body.password.encode(), config.DASH_PASSWORD.encode()):
        _fails[ip] = recent + [time.time()]
        time.sleep(1)
        raise HTTPException(401, "Wrong password.")
    _fails.pop(ip, None)
    exp = int(time.time()) + SESSION_DAYS * 86400
    res.set_cookie(COOKIE, f"{exp}.{_sign(exp)}", max_age=SESSION_DAYS * 86400, httponly=True,
                   secure=not config.FAKE_IG, samesite="strict", path="/")
    return {"ok": True}


@app.post("/api/logout")
def logout(res: Response):
    res.delete_cookie(COOKIE, path="/")
    return {"ok": True}


A = [Depends(authed)]


@app.get("/api/state", dependencies=A)
def state(req: Request):
    base = config.PUBLIC_URL or f"https://{req.headers.get('host', '')}"
    return {
        "account": account.state(),
        "usage": pacing.usage(),
        "settings": store.get_settings(),
        "active_now": pacing.in_active_hours(),
        "worker": worker.state,
        "tz": config.TZ,
        "mcp": {"url": f"{base}/mcp", "token": config.MCP_TOKEN, "connector_url": f"{base}/mcp/{config.MCP_TOKEN}"},
    }


# ---- connect --------------------------------------------------------------

class PasswordIn(BaseModel):
    username: str
    password: str
    remember: bool = True


class CodeIn(BaseModel):
    code: str


class SessionIn(BaseModel):
    sessionid: str


class ProxyIn(BaseModel):
    proxy: str = ""


@app.post("/api/connect/password", dependencies=A)
def connect_password(body: PasswordIn):
    if not body.username.strip() or not body.password:
        raise ValueError("Enter your Instagram username and password.")
    account.connect_password(body.username, body.password, body.remember)
    return account.state()


@app.post("/api/connect/code", dependencies=A)
def connect_code(body: CodeIn):
    account.submit_code(body.code)
    return account.state()


@app.post("/api/connect/session", dependencies=A)
def connect_session(body: SessionIn):
    account.connect_sessionid(body.sessionid)
    return account.state()


@app.post("/api/connect/proxy", dependencies=A)
def connect_proxy(body: ProxyIn):
    p = body.proxy.strip()
    if p and not p.startswith(("http://", "https://", "socks5://", "socks5h://")):
        raise ValueError("Use a proxy address like http://user:pass@host:port or socks5://host:port.")
    store.put_secret("proxy", p or None)
    return {"ok": True, "note": "Used from the next connect."}


@app.post("/api/disconnect", dependencies=A)
def disconnect():
    account.disconnect()
    return account.state()


@app.post("/api/forget-password", dependencies=A)
def forget_password():
    store.put_secret("password", None)
    return account.state()


# ---- posts, comments, DMs -------------------------------------------------

@app.get("/api/posts", dependencies=A)
def posts(amount: int = 12):
    return account.recent_posts(max(1, min(amount, 30)))


@app.get("/api/comments/{media_id}", dependencies=A)
def comments(media_id: str):
    return account.comments(media_id, 50)


class ReplyIn(BaseModel):
    comment_pk: str = ""
    text: str


@app.post("/api/comments/{media_id}/reply", dependencies=A)
def reply(media_id: str, body: ReplyIn):
    return account.reply_comment(media_id, body.comment_pk or None, body.text, True)


@app.get("/api/inbox", dependencies=A)
def inbox(unread: bool = False):
    return account.inbox(20, unread)


@app.get("/api/inbox/{thread_id}", dependencies=A)
def thread(thread_id: str):
    return account.thread(thread_id, 40)


class DmIn(BaseModel):
    text: str
    thread_id: str = ""
    username: str = ""


@app.post("/api/dm", dependencies=A)
def dm(body: DmIn):
    return account.send_dm(body.text, body.thread_id or None, body.username or None, None, True)


# ---- media + queue --------------------------------------------------------

@app.post("/api/media", dependencies=A)
async def upload(file: UploadFile = File(...)):
    data = await file.read(config.MAX_UPLOAD_MB * 1024 * 1024 + 1)
    return media.save_media(data, file.filename or "file")


@app.get("/api/media", dependencies=A)
def media_list():
    return media.list_files()


@app.get("/media/{name}", dependencies=A)
def media_file(name: str):
    p = config.MEDIA_DIR / name
    if "/" in name or name.startswith(".") or not p.is_file():
        raise HTTPException(404)
    return FileResponse(p)


class QueueIn(BaseModel):
    kind: str
    files: list[str]
    caption: str = ""
    run_at: int | None = None


@app.get("/api/queue", dependencies=A)
def queue():
    return media.list_queue()


@app.post("/api/queue", dependencies=A)
def queue_add(body: QueueIn):
    post = media.queue_post(body.kind, body.files, body.caption, body.run_at or int(time.time()))
    worker.poke()
    return post


@app.delete("/api/queue/{pid}", dependencies=A)
def queue_cancel(pid: int):
    store.x("update posts set status='cancelled' where id=? and status='queued'", (pid,))
    return {"ok": True}


@app.post("/api/queue/{pid}/retry", dependencies=A)
def queue_retry(pid: int):
    store.x("update posts set status='queued', error=null, run_at=? where id=? and status in ('failed','cancelled')",
            (int(time.time()), pid))
    worker.poke()
    return {"ok": True}


# ---- rules, settings, log -------------------------------------------------

class RuleIn(BaseModel):
    scope: str
    keywords: str
    reply: str = ""
    dm: str = ""


class RulePatch(BaseModel):
    enabled: bool


@app.get("/api/rules", dependencies=A)
def rules():
    return store.q("select * from rules order by id")


@app.post("/api/rules", dependencies=A)
def rule_add(body: RuleIn):
    return media.add_rule(body.scope, body.keywords, body.reply, body.dm)


@app.patch("/api/rules/{rid}", dependencies=A)
def rule_toggle(rid: int, body: RulePatch):
    store.x("update rules set enabled=? where id=?", (1 if body.enabled else 0, rid))
    return {"ok": True}


@app.delete("/api/rules/{rid}", dependencies=A)
def rule_delete(rid: int):
    store.x("delete from rules where id=?", (rid,))
    return {"ok": True}


@app.post("/api/settings", dependencies=A)
def settings(body: dict):
    auto = {k: body.pop(k) for k in ("auto_comments", "auto_dms") if k in body}
    body.pop("auto_since", None)
    store.save_settings(body)
    if auto:
        media.set_automation(auto.get("auto_comments"), auto.get("auto_dms"))
    worker.poke()
    return store.get_settings()


@app.post("/api/check-now", dependencies=A)
def check_now():
    return worker.tick_replies()


@app.get("/api/log", dependencies=A)
def log(limit: int = 80):
    return store.q("select * from log order by id desc limit ?", (max(1, min(limit, 300)),))


# ---- writing tools (the skill pack) --------------------------------------

class TextIn(BaseModel):
    text: str
    keywords: str = ""


@app.post("/api/tools/{tool}", dependencies=A)
def tools(tool: str, body: TextIn):
    if tool == "humanize":
        return skills.humanize(body.text)
    if tool == "detect":
        return skills.detect(body.text)
    if tool == "caption":
        return skills.caption_check(body.text, body.keywords)
    if tool == "hook":
        return skills.hook_score(body.text)
    raise HTTPException(404)


@app.get("/api/skills", dependencies=A)
def skill_list():
    return [{"name": s["name"], "description": s["description"]} for s in skills.list_skills()]


@app.get("/api/voice", dependencies=A)
def voice_get():
    p = config.DATA_DIR / "voice.md"
    return {"text": p.read_text(encoding="utf-8") if p.is_file() else (config.SKILLS_DIR / "voice.md").read_text(encoding="utf-8")}


@app.post("/api/voice", dependencies=A)
def voice_set(body: TextIn):
    (config.DATA_DIR / "voice.md").write_text(body.text[:20000], encoding="utf-8")
    return {"ok": True}


# ---- dashboard ------------------------------------------------------------

app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html", headers={"cache-control": "no-cache"})
