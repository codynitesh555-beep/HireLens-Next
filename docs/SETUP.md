# Environment setup and troubleshooting

The ignored root `.env` and `client/.env.local` have been created for this workspace; do not overwrite them. Supply an Atlas URI using database `hirelens_dev` in `.env`; do not commit `.env`. On a fresh checkout without `.env`, copy `.env.example` first. Set unique 32+ character `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`. Gemini is optional except for question generation. `.env` is local and ignored by Git. In this workspace the Atlas URI is configured, but current TLS handshakes to every discovered Atlas shard fail before certificate or authentication exchange; see the troubleshooting note below. Never weaken TLS verification to work around this. The Atlas host/database are prefilled in `.env.example` as a template only.

Redis: first run `npm run check:redis`. If it succeeds, use that service and do not create another container. If it fails, inspect `docker ps` for `hirelens-redis`; start that existing container if it is stopped. The API can start without Redis, but uploads remain queued until Redis and the worker are available. HireLens-Next uses the `BULLMQ_PREFIX` namespace (default `hirelens-next`) so other applications sharing Redis cannot consume its resume jobs. In this workspace the existing `hirelens-redis` container was restarted and reused; no duplicate was created.

AI service: Python 3.12 is recommended. `uv venv ai-service/.venv --python 3.12`; then `uv pip install --python ai-service/.venv/bin/python -r ai-service/requirements-full.txt`. Python 3.12.15 is available through uv. Install Tesseract and Poppler for OCR (`brew install tesseract poppler` on macOS). The sentence-transformer model loads on demand and can require a first-run model download; inference then runs locally. OCR is optional and returns a clear error when unavailable. Run from project root with `ai-service/.venv/bin/uvicorn app.main:app --app-dir ai-service --host 0.0.0.0 --port 8000`.

Worker requires a reachable MongoDB and Redis. Text-based PDFs are parsed with pypdf; scanned PDFs use OCR when configured and otherwise return a clear 422. Each file is limited to 10 MB, max 20 per request. Files live under private `server/uploads`.

Check `/api/v1/health`, `http://localhost:8000/health`, and Settings in the UI. `ai-service/.venv/bin/python -m pytest ai-service/tests -q` runs Python unit and synthetic-PDF service tests. `npm run test:ai-integration` runs a live Python parse → Node assessment → local model check (start FastAPI first). Run `npm run check:mongodb` for a read-only Atlas ping; it never prints the URI. Atlas remains the default database. If its TLS endpoint is unavailable, the explicit `mongodb-memory-server` fallback is an isolated local development service: run `npm run dev:mongodb-fallback`, then `npm run dev:local` and (if background work is needed) `npm run worker:local`. The local service binds only to `127.0.0.1:27018`, stores data under ignored `server/.mongodb-data`, and is never selected automatically or in production. Run `MONGODB_DEV_FALLBACK=true npm run check:mongodb:dev` to verify it. The Atlas check always uses `MONGODB_URI`. A missing Gemini key disables question generation with an explicit 503.

For Atlas TLS troubleshooting, use `npm run check:mongodb`; it reports sanitized per-shard TLS/selection error codes without displaying the URI. If Node and an independent TLS client both receive an alert before a certificate is presented, check Atlas/network-side logs and outbound TLS inspection or egress policy. Keep certificate verification enabled; do not set `tlsInsecure`, `tlsAllowInvalidCertificates`, or `NODE_TLS_REJECT_UNAUTHORIZED=0`. The local fallback is for development only and is not an Atlas substitute for deployment.

## Start the complete local app

Keep these processes running in separate terminals:

1. `npm run dev:mongodb-fallback`
2. `CLIENT_URL=http://127.0.0.1:5173 ai-service/.venv/bin/uvicorn app.main:app --app-dir ai-service --host 127.0.0.1 --port 8000`
3. `MONGODB_DEV_FALLBACK=true SERVER_PORT=5501 CLIENT_URL=http://127.0.0.1:5173 VITE_API_URL=http://127.0.0.1:5501/api/v1 npm run dev:local`
4. `MONGODB_DEV_FALLBACK=true npm run worker:local`

Redis must already be responding to `npm run check:redis`. Open `http://127.0.0.1:5173`. The API listens on `http://127.0.0.1:5501`, FastAPI on `http://127.0.0.1:8000`, and the local MongoDB fallback on `127.0.0.1:27018`. These commands explicitly select the loopback database and HireLens-Next’s isolated Redis namespace.
