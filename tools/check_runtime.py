"""Are numpy, sgp4 and spiceypy there? The launchers run this before the Studio.

    python tools/check_runtime.py             only look
    python tools/check_runtime.py --install   fetch what is missing into the Studio's own folder, once

Exit code: 0 the Studio can start, 1 numpy is missing and the Studio cannot start.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "engine"))
import own_packages as own          # noqa: E402

lost = own.missing()
if lost and "--install" in sys.argv:
    print(f"Getting {', '.join(lost)} once, about 70 MB on the disk. This can take a few minutes...", flush=True)
    why = own.install()
    lost = own.missing()
    if lost and why:
        print(f"That did not work: {why}")
if any(name in own.REQUIRED for name in lost):
    print(own.explain(lost))
    sys.exit(1)
for name in lost:
    print(f"Note: {name} is missing, so {own.WITHOUT[name]}. Start again with an internet connection to get it.")
