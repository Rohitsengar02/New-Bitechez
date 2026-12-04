"""Uploaded media, the post queue, rules and automation switches (shared by the dashboard API and MCP)."""
import io
import ipaddress
import json
import secrets
import socket
import time
from urllib.parse import urlparse

import requests
from PIL import Image, ImageOps

from . import config, store

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp"}
VIDEO_EXT = {".mp4", ".mov"}
KINDS = {"photo", "album", "reel", "story"}


def save_media(data: bytes, filename: str) -> dict:
    ext = ("." + filename.rsplit(".", 1)[-1].lower()) if "." in filename else ""
    if len(data) > config.MAX_UPLOAD_MB * 1024 * 1024:
        raise ValueError(f"Files over {config.MAX_UPLOAD_MB} MB are not accepted.")
    config.MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    base = time.strftime("%Y%m%d-") + secrets.token_hex(5)
    if ext in VIDEO_EXT:
        name = base + ext
        (config.MEDIA_DIR / name).write_bytes(data)
        return {"name": name, "type": "video", "size": len(data)}
    if ext in IMAGE_EXT or not ext:
        try:
            img = Image.open(io.BytesIO(data))
            img = ImageOps.exif_transpose(img).convert("RGB")
        except Exception as e:  # noqa: BLE001
            raise ValueError("That file is not a photo Instagram can use (JPG, PNG or WebP).") from e
        # Instagram wants JPEG between 4:5 and 1.91:1 and at most 1080 px wide.
        w, h = img.size
        r = w / h
        if r < 0.8:
            nh = int(w / 0.8)
            top = (h - nh) // 2
            img = img.crop((0, top, w, top + nh))
        elif r > 1.91:
            nw = int(h * 1.91)
            left = (w - nw) // 2
            img = img.crop((left, 0, left + nw, h))
        if img.width > 1080:
            img = img.resize((1080, int(img.height * 1080 / img.width)), Image.LANCZOS)
        name = base + ".jpg"
        img.save(config.MEDIA_DIR / name, "JPEG", quality=92)
        return {"name": name, "type": "image", "size": (config.MEDIA_DIR / name).stat().st_size}
    raise ValueError("Use a JPG, PNG or WebP photo, or an MP4/MOV video.")


def _public_host(host: str) -> bool:
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except (socket.gaierror, ValueError):
        return False


def download(url: str) -> dict:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname or not _public_host(u.hostname):
        raise ValueError("Only public http(s) links can be downloaded.")
    limit = config.MAX_UPLOAD_MB * 1024 * 1024
    with requests.get(url, stream=True, timeout=30, allow_redirects=False) as r:
        r.raise_for_status()
        buf = io.BytesIO()
        for chunk in r.iter_content(65536):
            buf.write(chunk)
            if buf.tell() > limit:
                raise ValueError("That file is too big.")
        ctype = r.headers.get("content-type", "")
    name = u.path.rsplit("/", 1)[-1] or "file"
    if "." not in name:
        name += ".mp4" if "video" in ctype else ".jpg"
    return save_media(buf.getvalue(), name)


def list_files() -> list[dict]:
    if not config.MEDIA_DIR.is_dir():
        return []
    files = sorted(config.MEDIA_DIR.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True)[:100]
    return [{"name": p.name, "type": "video" if p.suffix in VIDEO_EXT else "image", "size": p.stat().st_size}
            for p in files if p.is_file()]


def queue_post(kind: str, files: list[str], caption: str, run_at: int) -> dict:
    if kind not in KINDS:
        raise ValueError("kind must be photo, album, reel or story.")
    files = [f for f in files if f]
    for f in files:
        if "/" in f or "\\" in f or f.startswith(".") or not (config.MEDIA_DIR / f).is_file():
            raise ValueError(f"File {f} was not found. Upload it first.")
    if not files:
        raise ValueError("Add a photo or video.")
    if kind == "album" and not 2 <= len(files) <= 10:
        raise ValueError("A carousel needs 2 to 10 files.")
    if kind == "reel" and not files[0].endswith((".mp4", ".mov")):
        raise ValueError("A reel needs an MP4 or MOV video.")
    if kind == "photo" and files[0].endswith((".mp4", ".mov")):
        raise ValueError("Use Reel for a video.")
    if len(caption) > 2200:
        raise ValueError("Instagram captions stop at 2,200 characters.")
    pid = store.x("insert into posts(kind,files,caption,run_at,created_at) values(?,?,?,?,?)",
                  (kind, json.dumps(files), caption, int(run_at), int(time.time())))
    return list_queue(pid)[0]


def list_queue(pid: int | None = None) -> list[dict]:
    rows = store.q("select * from posts where id=?", (pid,)) if pid else \
        store.q("select * from posts order by case status when 'queued' then 0 when 'posting' then 0 else 1 end, "
                "run_at desc limit 50")
    for r in rows:
        r["files"] = json.loads(r["files"])
    return rows


def add_rule(scope: str, keywords: str, reply: str, dm: str = "") -> dict:
    if scope not in ("comment", "dm"):
        raise ValueError("scope must be comment or dm.")
    if not keywords.strip():
        raise ValueError("Add at least one keyword, or * for any message.")
    if not reply.strip() and not (scope == "comment" and dm.strip()):
        raise ValueError("Write the reply.")
    rid = store.x("insert into rules(scope,keywords,reply,dm,created_at) values(?,?,?,?,?)",
                  (scope, keywords.strip(), reply.strip(), dm.strip() if scope == "comment" else "", int(time.time())))
    return store.q("select * from rules where id=?", (rid,))[0]


def set_automation(auto_comments: bool | None, auto_dms: bool | None) -> dict:
    cur = store.get_settings()
    patch: dict = {}
    if auto_comments is not None:
        patch["auto_comments"] = auto_comments
    if auto_dms is not None:
        patch["auto_dms"] = auto_dms
    turning_on = (patch.get("auto_comments") and not cur["auto_comments"]) or \
                 (patch.get("auto_dms") and not cur["auto_dms"])
    if turning_on:
        # Only answer things that arrive from now on, never the backlog.
        patch["auto_since"] = int(time.time())
    s = store.save_settings(patch)
    return {"auto_comments": s["auto_comments"], "auto_dms": s["auto_dms"]}
