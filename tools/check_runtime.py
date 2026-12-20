"""Exit 0 if the scientific packages import (bundled wheels count), else 1."""
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
vendor = root / "vendor" / "python"
if vendor.is_dir() and sys.platform == "win32" and sys.version_info[:2] == (3, 14):
    sys.path.insert(0, str(vendor))
missing = []
for mod in ("numpy", "sgp4", "spiceypy"):
    try:
        __import__(mod)
    except ImportError:
        missing.append(mod)
if missing:
    print("Missing optional packages:", ", ".join(missing))
sys.exit(1 if missing else 0)
