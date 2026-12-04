"""SQLite storage: settings, encrypted secrets, scheduled posts, auto-reply rules, activity log."""
import base64
import hashlib
import json
import sqlite3
import threading
import time
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

from . import config

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None

DEFAULTS: dict[str, Any] = {
    # Daily caps. Instagram watches volume; these stay well under what gets accounts flagged.
    "cap_post": 3,
    "cap_story": 5,
    "cap_comment": 40,
    "cap_dm": 25,
    # Random gap, in seconds, between two automatic actions.
    "gap_min": 45,
    "gap_max": 150,
    # Automatic replies only run between these local hours.
    "active_from": 9,
    "active_to": 22,
    # Minutes between checks for new comments and DMs (a random value in this range).
    "poll_min": 12,
    "poll_max": 25,
    "auto_comments": False,
    "auto_dms": False,
    "auto_since": 0,
    "posts_to_watch": 5,
}

SCHEMA = """
create table if not exists kv (k text primary key, v text not null);
create table if not exists posts (
  id integer primary key autoincrement,
  kind text not null,              -- photo | album | reel | story
  files text not null,             -- json list of file names in MEDIA_DIR
  caption text not null default '',
  run_at integer not null,
  status text not null default 'queued',   -- queued | posting | done | failed | cancelled
  error text,
  code text,                       -- instagram shortcode once posted
  created_at integer not null
);
create table if not exists rules (
  id integer primary key autoincrement,
  scope text not null,             -- comment | dm
  keywords text not null,          -- comma separated, or * for anything
  reply text not null,             -- variants separated by a line with ---
  dm text not null default '',     -- comment rules only: also send this as a DM
  enabled integer not null default 1,
  hits integer not null default 0,
  created_at integer not null
);
create table if not exists handled (id text primary key, at integer not null);
create table if not exists log (
  id integer primary key autoincrement,
  at integer not null,
  kind text not null,              -- post | story | comment | dm | login | system
  ok integer not null,
  detail text not null
);
create index if not exists log_at on log(at);
"""


def db() -> sqlite3.Connection:
    global _conn
    with _lock:
        if _conn is None:
            config.DATA_DIR.mkdir(parents=True, exist_ok=True)
            config.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
            _conn = sqlite3.connect(config.DB_PATH, check_same_thread=False, isolation_level=None)
            _conn.row_factory = sqlite3.Row
            _conn.execute("pragma journal_mode=wal")
            _conn.executescript(SCHEMA)
        return _conn


def q(sql: str, args: tuple = ()) -> list[dict]:
    with _lock:
        return [dict(r) for r in db().execute(sql, args).fetchall()]


def x(sql: str, args: tuple = ()) -> int:
    with _lock:
        cur = db().execute(sql, args)
        return cur.lastrowid or cur.rowcount


# ---- settings -------------------------------------------------------------

def get_settings() -> dict:
    out = dict(DEFAULTS)
    row = q("select v from kv where k='settings'")
    if row:
        out.update({k: v for k, v in json.loads(row[0]["v"]).items() if k in DEFAULTS})
    return out


def save_settings(patch: dict) -> dict:
    cur = get_settings()
    for k, v in patch.items():
        if k not in DEFAULTS:
            continue
        d = DEFAULTS[k]
        if isinstance(d, bool):
            v = bool(v)
        elif isinstance(d, int):
            v = int(v)
        cur[k] = v
    # keep values sane
    cur["gap_min"] = max(20, cur["gap_min"])
    cur["gap_max"] = max(cur["gap_min"] + 10, cur["gap_max"])
    cur["poll_min"] = max(5, cur["poll_min"])
    cur["poll_max"] = max(cur["poll_min"] + 1, cur["poll_max"])
    cur["active_from"] = min(23, max(0, cur["active_from"]))
    cur["active_to"] = min(24, max(cur["active_from"] + 1, cur["active_to"]))
    cur["posts_to_watch"] = min(12, max(1, cur["posts_to_watch"]))
    for k in ("cap_post", "cap_story", "cap_comment", "cap_dm"):
        cur[k] = max(0, cur[k])
    x("insert into kv(k,v) values('settings',?) on conflict(k) do update set v=excluded.v", (json.dumps(cur),))
    return cur


# ---- encrypted values -----------------------------------------------------

def _fernet() -> Fernet:
    key = hashlib.sha256(("bitechez-ig:" + config.SECRET).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def put_secret(name: str, value: str | None) -> None:
    if value is None or value == "":
        x("delete from kv where k=?", ("secret:" + name,))
        return
    token = _fernet().encrypt(value.encode()).decode()
    x("insert into kv(k,v) values(?,?) on conflict(k) do update set v=excluded.v", ("secret:" + name, token))


def get_secret(name: str) -> str | None:
    row = q("select v from kv where k=?", ("secret:" + name,))
    if not row:
        return None
    try:
        return _fernet().decrypt(row[0]["v"].encode()).decode()
    except InvalidToken:
        return None


# ---- log ------------------------------------------------------------------

def log(kind: str, ok: bool, detail: str) -> None:
    x("insert into log(at,kind,ok,detail) values(?,?,?,?)", (int(time.time()), kind, 1 if ok else 0, detail[:500]))
    x("delete from log where at < ?", (int(time.time()) - 60 * 86400,))


def is_handled(key: str) -> bool:
    return bool(q("select 1 from handled where id=?", (key,)))


def mark_handled(key: str) -> None:
    x("insert or ignore into handled(id,at) values(?,?)", (key, int(time.time())))
