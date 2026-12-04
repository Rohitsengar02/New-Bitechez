"""The free MCP server: Instagram actions + the skill pack's tools and prompts, over streamable HTTP at /mcp."""
import json
import time
from datetime import datetime
from zoneinfo import ZoneInfo

import anyio
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.prompts import Prompt
from mcp.server.transport_security import TransportSecuritySettings

from . import config, media, pacing, skills, store, worker
from .account import account

mcp = FastMCP(
    "BiteChez Instagram",
    instructions=(
        "Tools for one Instagram account connected at the BiteChez Instagram dashboard (no official API). "
        "Daily limits and human-like gaps are enforced server side; if a tool says a limit is reached, stop. "
        "Draft text with the ig-* prompts, run it through humanize_text and caption_check, and ask the user "
        "before publishing or sending anything."
    ),
    stateless_http=True,
    json_response=True,
    transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
)


async def _t(fn, *a, **k):
    return await anyio.to_thread.run_sync(lambda: fn(*a, **k))


def _when(run_at: str | None) -> int:
    if not run_at:
        return int(time.time())
    dt = datetime.fromisoformat(run_at)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=ZoneInfo(config.TZ))
    return int(dt.timestamp())


# ---- account --------------------------------------------------------------

@mcp.tool()
async def instagram_status() -> dict:
    """Connection status, profile numbers, today's usage against daily limits, and automation switches."""
    s = store.get_settings()
    return {"account": account.state(), "usage_today": pacing.usage(),
            "automation": {"auto_comments": s["auto_comments"], "auto_dms": s["auto_dms"]}}


@mcp.tool()
async def instagram_recent_posts(amount: int = 12) -> list[dict]:
    """The account's latest posts with ids, captions, likes and comment counts."""
    return await _t(account.recent_posts, max(1, min(amount, 30)))


@mcp.tool()
async def instagram_comments(media_id: str, amount: int = 30) -> list[dict]:
    """Comments on one of the account's posts (media_id from instagram_recent_posts)."""
    return await _t(account.comments, media_id, max(1, min(amount, 100)))


@mcp.tool()
async def instagram_reply_comment(media_id: str, comment_id: str, text: str) -> dict:
    """Reply under a comment. Counts toward the daily comment limit."""
    return await _t(account.reply_comment, media_id, comment_id, text, True)


@mcp.tool()
async def instagram_inbox(unread_only: bool = False, amount: int = 20) -> list[dict]:
    """Direct message threads, newest first."""
    return await _t(account.inbox, max(1, min(amount, 40)), unread_only)


@mcp.tool()
async def instagram_thread(thread_id: str, amount: int = 30) -> list[dict]:
    """Messages in one DM thread, oldest first."""
    return await _t(account.thread, thread_id, max(1, min(amount, 100)))


@mcp.tool()
async def instagram_send_dm(text: str, thread_id: str = "", username: str = "") -> dict:
    """Send a DM into an existing thread (thread_id) or to a username. Counts toward the daily DM limit.
    Only message people who wrote to the account or expect to hear from it; cold DMs get accounts banned."""
    return await _t(account.send_dm, text, thread_id or None, username or None, None, True)


# ---- publishing -----------------------------------------------------------

@mcp.tool()
async def instagram_media_files() -> list[dict]:
    """Photos and videos already uploaded on the dashboard, usable as `files` in instagram_publish."""
    return media.list_files()


@mcp.tool()
async def instagram_publish(kind: str, caption: str = "", files: list[str] | None = None,
                            urls: list[str] | None = None, run_at: str = "") -> dict:
    """Queue a post. kind: photo | album (2-10 files) | reel (mp4) | story.
    files: names from instagram_media_files; urls: public https image/video links to download.
    run_at: ISO time (local time if no zone) to schedule, empty for now (published within a minute)."""
    names = list(files or [])
    for u in urls or []:
        names.append((await _t(media.download, u))["name"])
    post = await _t(media.queue_post, kind, names, caption, _when(run_at))
    worker.poke()
    return post


@mcp.tool()
async def instagram_queue() -> list[dict]:
    """Scheduled, posted and failed posts (latest 50)."""
    return media.list_queue()


@mcp.tool()
async def instagram_cancel_post(post_id: int) -> dict:
    """Cancel a queued post."""
    n = store.x("update posts set status='cancelled' where id=? and status='queued'", (post_id,))
    return {"cancelled": bool(n)}


# ---- auto replies ---------------------------------------------------------

@mcp.tool()
async def instagram_rules() -> list[dict]:
    """Keyword auto-reply rules for comments and DMs."""
    return store.q("select * from rules order by id")


@mcp.tool()
async def instagram_add_rule(scope: str, keywords: str, reply: str, dm: str = "") -> dict:
    """Add an auto-reply rule. scope: comment | dm. keywords: comma separated, or * for anything.
    reply: the text; put several versions separated by a line '---' and one is picked at random.
    {name} becomes the person's username. dm (comment rules only): also DM them this text."""
    return media.add_rule(scope, keywords, reply, dm)


@mcp.tool()
async def instagram_delete_rule(rule_id: int) -> dict:
    """Delete an auto-reply rule."""
    return {"deleted": bool(store.x("delete from rules where id=?", (rule_id,)))}


@mcp.tool()
async def instagram_set_automation(auto_comments: bool | None = None, auto_dms: bool | None = None) -> dict:
    """Switch automatic comment replies and/or DM replies on or off."""
    return media.set_automation(auto_comments, auto_dms)


@mcp.tool()
async def instagram_activity(limit: int = 30) -> list[dict]:
    """Recent activity log: posts, replies, DMs, logins, warnings."""
    return store.q("select * from log order by id desc limit ?", (max(1, min(limit, 200)),))


# ---- skill pack tools -----------------------------------------------------

@mcp.tool()
async def humanize_text(text: str) -> dict:
    """Clean a draft: em dashes, invisible characters, stock AI phrases. Returns the cleaned text and what changed."""
    return await _t(skills.humanize, text)


@mcp.tool()
async def human_score(text: str) -> dict:
    """Score how human a draft reads, 0-100, with five checks and a verdict."""
    return await _t(skills.detect, text)


@mcp.tool()
async def caption_check(caption: str, keywords: str = "") -> dict:
    """Lint a caption: what shows before "more", length, hashtags, links. keywords: comma separated search terms."""
    return await _t(skills.caption_check, caption, keywords)


@mcp.tool()
async def hook_score(hook: str) -> dict:
    """Score a Reel hook out of 100 and name its weakest part."""
    return await _t(skills.hook_score, hook)


@mcp.tool()
async def reel_beats(script: str, target_seconds: int = 30) -> dict:
    """Time a Reel script into a beat sheet against a target length."""
    return await _t(skills.beats, script, target_seconds)


def _register_prompts() -> None:
    for sk in skills.list_skills():
        name = sk["name"]

        def make(n=name):
            def fn(request: str = "") -> str:
                body = skills.skill_text(n)
                return body + (f"\n\n---\nThe user's request: {request}" if request else "")
            return fn

        mcp.add_prompt(Prompt.from_function(make(), name=name, description=sk["description"]))


_register_prompts()
