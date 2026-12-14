#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
HOST="${ATLAS_HOST:-127.0.0.1}"
PORT="${ATLAS_PORT:-${PORT:-8000}}"
echo "Starting Antariksha Cosmic Observatory at http://${HOST}:${PORT}/"
if command -v python3 >/dev/null 2>&1; then
  exec python3 server.py
fi
exec python server.py
