#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

USE_COMPOSE=0
if docker compose version >/dev/null 2>&1; then
  USE_COMPOSE=1
fi

cleanup() {
  if [ "$USE_COMPOSE" -eq 1 ]; then
    docker compose stop backend >/dev/null 2>&1 || true
  else
    docker stop simutrace-backend >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

if [ "$USE_COMPOSE" -eq 1 ]; then
  docker compose up -d --build backend
else
  docker build -t simutrace-backend "$ROOT_DIR/backend"
  docker stop simutrace-backend >/dev/null 2>&1 || true
  docker run --rm -d --name simutrace-backend -p 8000:8000 simutrace-backend
fi

npm --prefix "$ROOT_DIR/frontend" run dev
