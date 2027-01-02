"""Where the Studio finds numpy, sgp4 and spiceypy.

On Windows with Python 3.14 they come along (vendor/python). On other systems they are installed once into the Studio's
own folder, user/packages/<Python and system>: many systems do not let a program add packages to their Python, and one
folder for each Python version keeps a new Python from loading parts that were built for the old one.

Only numpy is required. Without sgp4 there are no satellites, without spiceypy the positions are less exact.
"""
from __future__ import annotations

import importlib
import importlib.util
import os
import subprocess
import sys
import sysconfig
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
USER = Path(os.getenv("ANTARIKSHA_USER_DIR") or ROOT / "user")
OWN = USER / "packages" / f"{sys.implementation.cache_tag}-{sysconfig.get_platform()}"
REQUIRED, GOOD = ("numpy",), ("sgp4", "spiceypy")
WITHOUT = {"sgp4": "satellites cannot be shown", "spiceypy": "moons, eclipses and exact positions are missing"}


def on_path() -> None:
    shared = os.getenv("ANTARIKSHA_VENDOR")
    bundled = next((v for v in ((Path(shared),) if shared else (ROOT / "vendor", ROOT.parent / "vendor")) if (v / "three").exists()), ROOT / "vendor") / "python"
    if bundled.is_dir() and sys.platform == "win32" and sys.version_info[:2] == (3, 14) and str(bundled) not in sys.path:
        sys.path.insert(0, str(bundled))
    if OWN.is_dir() and str(OWN) not in sys.path:
        sys.path.append(str(OWN))
    importlib.invalidate_caches()


def missing(names=REQUIRED + GOOD) -> list[str]:
    """What does not load. A package that is there but broken, or built for another Python, counts as missing."""
    on_path()
    out = []
    for name in names:
        try:
            importlib.import_module(name)
        except ImportError:
            out.append(name)
    return out


def install() -> str:
    """Empty when it worked, else the reason in pip's words. numpy alone is tried too: the others are not made for every system."""
    why = _pip("-r", str(ROOT / "requirements.txt"))
    if why and missing(REQUIRED):
        _pip(*REQUIRED)
    return why


def _pip(*what: str) -> str:
    try:
        OWN.mkdir(parents=True, exist_ok=True)
        done = subprocess.run([sys.executable, "-m", "pip", "install", "--only-binary=:all:", "--disable-pip-version-check", "--no-input",
                               "--upgrade", "--target", str(OWN), *what],
                              capture_output=True, text=True, errors="replace", timeout=1200)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return str(exc)
    return "" if done.returncode == 0 else (done.stderr.strip().splitlines() or ["no reason given"])[-1]


def explain(lost: list[str]) -> str:
    version = ".".join(map(str, sys.version_info[:2]))
    return "\n".join((
        "", "  Antariksha Studio can't start yet.",
        f"  It needs the Python package {lost[0]}, and this Python ({version}) doesn't have it.", "",
        "  What to do, one of these:",
        "    1. Connect to the internet and start the Studio again. It then fetches the package by itself.",
        "    2. On Windows, install Python 3.14 from https://www.python.org/downloads/. The Studio brings",
        "       everything else for it, so no internet is needed after that.", ""))
