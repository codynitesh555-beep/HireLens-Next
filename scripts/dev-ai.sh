#!/usr/bin/env bash
set -euo pipefail
if [[ -f .env ]]; then set -a; source .env; set +a; fi
exec ai-service/.venv/bin/uvicorn app.main:app --reload --reload-dir ai-service/app --app-dir ai-service --host 0.0.0.0 --port "${AI_SERVICE_PORT:-8000}"
