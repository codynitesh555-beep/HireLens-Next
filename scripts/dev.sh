#!/usr/bin/env bash
set -euo pipefail
npm run dev &
web_api_pid=$!
if [[ -x ai-service/.venv/bin/uvicorn ]]; then ai-service/.venv/bin/uvicorn app.main:app --app-dir ai-service --host 0.0.0.0 --port 8000 & ai_pid=$!; else echo 'AI service environment missing; see docs/SETUP.md'; fi
cleanup(){ kill "$web_api_pid" ${ai_pid:-} 2>/dev/null || true; }
trap cleanup EXIT INT TERM
wait
