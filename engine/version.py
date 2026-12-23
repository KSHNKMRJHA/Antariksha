"""The version of this Studio, in one place: the file VERSION in the Studio folder.

tools/release_update.py writes the number of the release into it, so every way to update (the Studio itself, the
helper, or a zip) brings it along. The program and its engine are released together and share it. A copy of the
code from GitHub says "dev".
"""
import re
from pathlib import Path


def read(root: Path) -> str:
    try:
        text = (root / "VERSION").read_text(encoding="utf-8").strip().removeprefix("v")
    except (OSError, ValueError):
        return "dev"
    return text if re.fullmatch(r"\d+(\.\d+)+", text) else "dev"


VERSION = read(Path(__file__).resolve().parents[1])
