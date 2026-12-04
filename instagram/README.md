# BiteChez Instagram agent (mcp.bitechez.com)

A free, self-hosted dashboard and MCP server that runs one Instagram account **without the official Instagram API**.
It runs as the `instagram` service in `docker-compose.yml` and Caddy serves it at `https://mcp.<DOMAIN>`.

> **Risk:** this signs in the way the Instagram app does (via [instagrapi](https://github.com/subzeroid/instagrapi)).
> That breaks Instagram's terms of use, and Instagram can lock or ban accounts that behave like bots.
> The agent keeps volume low (daily caps), waits random gaps between actions, types "slowly", rests outside active
> hours and pauses itself for 6 hours when Instagram asks it to slow down. The risk is lower, never zero.

## What it does

| Area | What you get |
| --- | --- |
| Connect | Username + password (with 2FA and email/SMS security codes entered on the page), or a browser `sessionid` cookie. Optional proxy. Session, password and proxy are encrypted at rest with `IG_SECRET`. |
| Post | Photo, carousel, reel, story. Upload, preview, schedule or post now. Photos are cropped to Instagram's 4:5 to 1.91:1 range and resized to 1080 px. |
| Inbox | Read DM threads and reply, or start a message to a username. |
| Comments | Read comments on your posts and reply. |
| Auto-reply | Keyword rules for comments (reply under the comment, and optionally DM the person) and for DMs. Several reply versions picked at random. Only new messages are answered, never the backlog. |
| Safety | Daily caps for posts, stories, comment replies, DMs; random gap range; active hours; check interval. |
| Writing tools | The [instagram-agent-skill](https://github.com/Jakeschincariol/instagram-agent-skill) pack (MIT, vendored in `skills/`): humanizer, human score, caption linter, hook score, reel beat timer, plus the 13 `ig-*` skills. |
| MCP | Every action above as MCP tools, and the 13 skills as MCP prompts, at `/mcp` (streamable HTTP). |

## Settings (VPS `.env`)

`deploy/install.sh` adds these once, with random values:

- `IG_DASH_PASSWORD` dashboard password
- `IG_MCP_TOKEN` MCP bearer token
- `IG_SECRET` encryption key for the Instagram session (changing it forgets the connected account)
- optional `IG_TZ` (default `Asia/Kolkata`), `IG_MEM_LIMIT` (default `768m`)

Instagram credentials are never in `.env` or the repo: you type them on the dashboard.

## Connect Claude

- Claude Code: `claude mcp add --transport http bitechez-instagram https://mcp.<DOMAIN>/mcp --header "Authorization: Bearer <IG_MCP_TOKEN>"`
- Claude.ai / Claude Desktop custom connector: `https://mcp.<DOMAIN>/mcp/<IG_MCP_TOKEN>` (the token is in the URL because connectors cannot send headers; keep that URL private).

The dashboard's Settings page shows both, filled in.

## Develop

```bash
cd instagram
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt && pip install --no-deps moviepy==2.2.1 && pip install pytest
python -m pytest -q tests            # runs against a fake Instagram (IG_FAKE=1)
```
