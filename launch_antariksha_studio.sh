#!/usr/bin/env sh
# Antariksha Studio launcher for Linux and macOS. Works from any folder.
cd "$(dirname "$0")" || exit 1
PY=""
for c in python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)'; then PY="$c"; break; fi
done
if [ -z "$PY" ]; then
  echo "[Antariksha Studio] Python 3.10+ not found. Install it (python.org, apt/dnf, or brew install python) and retry."
  exit 1
fi
if ! "$PY" tools/check_runtime.py; then
  echo "Installing numpy, sgp4, spiceypy once..."
  "$PY" -m pip install --user -r requirements.txt || echo "Continuing in Kepler fallback mode."
fi
[ -f user/updates/release/pending.json ] && "$PY" tools/update.py recover
exec "$PY" studio_server.py "$@"
