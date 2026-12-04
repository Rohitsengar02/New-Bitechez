"""Settings for the BiteChez Instagram agent. Everything comes from the environment (the VPS .env)."""
import os
from pathlib import Path

DATA_DIR = Path(os.environ.get("IG_DATA_DIR", "/data"))
MEDIA_DIR = DATA_DIR / "media"
DB_PATH = DATA_DIR / "agent.db"

# Password for the dashboard at mcp.<domain>. install.sh generates one.
DASH_PASSWORD = os.environ.get("IG_DASH_PASSWORD", "")
# Bearer token for the MCP endpoint (Claude and other MCP clients). install.sh generates one.
MCP_TOKEN = os.environ.get("IG_MCP_TOKEN", "")
# Key for encrypting the Instagram session, password and proxy at rest.
SECRET = os.environ.get("IG_SECRET", "")
PUBLIC_URL = os.environ.get("IG_PUBLIC_URL", "").rstrip("/")
# Local time zone for "active hours" and the schedule shown on the dashboard.
TZ = os.environ.get("IG_TZ", "Asia/Kolkata")
SKILLS_DIR = Path(os.environ.get("IG_SKILLS_DIR", Path(__file__).resolve().parent.parent / "skills"))
# Set to 1 only in tests: swaps Instagram for an in-memory fake.
FAKE_IG = os.environ.get("IG_FAKE", "") == "1"
MAX_UPLOAD_MB = int(os.environ.get("IG_MAX_UPLOAD_MB", "100"))


def check() -> list[str]:
    missing = [n for n, v in (("IG_DASH_PASSWORD", DASH_PASSWORD), ("IG_MCP_TOKEN", MCP_TOKEN), ("IG_SECRET", SECRET)) if not v]
    if DASH_PASSWORD and len(DASH_PASSWORD) < 10:
        missing.append("IG_DASH_PASSWORD (must be 10+ characters)")
    if MCP_TOKEN and len(MCP_TOKEN) < 24:
        missing.append("IG_MCP_TOKEN (must be 24+ characters)")
    return missing
