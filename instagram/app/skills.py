"""The Instagram agent skill pack (github.com/Jakeschincariol/instagram-agent-skill, MIT), vendored in ../skills.

Its five Python tools are offline text checkers (no network). They run here as subprocesses with --json,
and every SKILL.md is served to MCP clients as a prompt.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

from . import config


def _run(script: str, args: list[str], text: str) -> dict:
    path = config.SKILLS_DIR / script
    out = subprocess.run([sys.executable, "-I", str(path), *args, "--json"], input=text, capture_output=True,
                         text=True, timeout=20, cwd=path.parent)
    if out.returncode not in (0, 1, 2) or not out.stdout.strip():
        raise RuntimeError(f"{script} failed: {out.stderr.strip()[:300]}")
    return json.loads(out.stdout)


def humanize(text: str) -> dict:
    """Strip em dashes, invisible characters and stock AI phrases. Returns {text, report}."""
    return _run("ig-human/humanize.py", ["-"], text)


def detect(text: str) -> dict:
    """Score how human a draft reads (0-100) with a verdict."""
    return _run("ig-human/detect.py", ["-"], text)


def caption_check(text: str, keywords: str = "") -> dict:
    """Lint a caption: length, the 125 characters shown before "more", hashtags, links."""
    return _run("ig-caption/caption.py", ["-", "--keywords", keywords], text)


def hook_score(hook: str) -> dict:
    """Score a Reel hook out of 100."""
    return _run("ig-reel/hookscore.py", ["--hook", hook], "")


def beats(script: str, target: int = 30) -> dict:
    """Time a Reel script into beats against a target length in seconds."""
    return _run("ig-reel/beats.py", ["-", "--target", str(target)], script)


def list_skills() -> list[dict]:
    out = []
    for f in sorted(config.SKILLS_DIR.glob("ig-*/SKILL.md")):
        body = f.read_text(encoding="utf-8")
        m = re.search(r"^description:[ \t]*(?:>-?|\|-?)?[ \t]*(.*(?:\n[ \t]+.*)*)", body, re.M)
        desc = " ".join(m.group(1).split()) if m else ""
        out.append({"name": f.parent.name, "description": desc[:400], "path": f})
    return out


def skill_text(name: str) -> str:
    f = config.SKILLS_DIR / name / "SKILL.md"
    if not re.fullmatch(r"ig-[a-z]+", name) or not f.is_file():
        raise ValueError("Unknown skill.")
    voice = Path(config.DATA_DIR / "voice.md")
    extra = f"\n\n---\nThe account's voice notes (voice.md):\n{voice.read_text(encoding='utf-8')}" if voice.is_file() else ""
    return f.read_text(encoding="utf-8") + extra
