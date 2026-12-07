#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-8080}"
URL="http://localhost:${PORT}"

if command -v node >/dev/null 2>&1; then
  node --check modes.js
  node --check app.js
fi

if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "${URL}") &
fi

exec python3 -m http.server "${PORT}"
