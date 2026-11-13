# HireLens AI

A recruitment intelligence workspace for evidence-based candidate review. AI features support recruiter judgment; scores are not hiring probabilities, and no candidate is automatically rejected.

## Architecture

- `client/`: React, TypeScript, Vite, React Router, TanStack Query, Axios, React Hook Form ecosystem, Zod, Recharts dependency, Lucide, Tailwind.
- `server/`: Express, TypeScript, Mongoose, JWT cookies, tenant-scoped APIs, BullMQ resume worker, Gemini interview question integration.
- `ai-service/`: FastAPI, Pydantic and pypdf extractive resume parsing and job description analysis.
- `docker-compose.yml`: Redis 7 only. Existing healthy `hirelens-redis` is reused by Compose.

See [architecture](docs/ARCHITECTURE.md), [API](docs/API.md), and [setup/troubleshooting](docs/SETUP.md).

## Requirements

Node 20+, npm 10+, Python 3.12, uv, and Docker (for Redis). uv provides Python 3.12.15 in this workspace.

## Setup

1. The ignored root `.env` and `client/.env.local` are configured for this machine (API :5500 because :5000 was occupied). Fill in `MONGODB_URI` for `cluster0.hbioqjf.mongodb.net/hirelens_dev` and `GEMINI_API_KEY` for question generation. Do not overwrite the generated local JWT secrets. If `.env` is absent on another checkout, copy `.env.example` and generate unique secrets.
2. Run `npm install` at the repository root.
3. Verify Redis with `npm run check:redis`. If it responds, reuse it and do not run Compose. If unavailable, first inspect whether `hirelens-redis` already exists; only create it if it does not.
4. Create and populate the Python environment: `uv venv ai-service/.venv --python 3.12 && uv pip install --python ai-service/.venv/bin/python -r ai-service/requirements-full.txt`. The embedding model is loaded locally on first match. OCR also needs system Tesseract and Poppler (`brew install tesseract poppler` on macOS).
5. In one terminal: `npm run dev` (web :5173; API uses `SERVER_PORT`, configured as :5500 in this workspace; `.env.example` defaults to :5000). This uses Atlas by default. If Atlas TLS is unavailable, run `npm run dev:mongodb-fallback` in a separate terminal, then use the explicitly local-only `npm run dev:local` and `npm run worker:local` commands. These require `MONGODB_DEV_FALLBACK=true` at process launch and never change or replace `MONGODB_URI`.
6. In another: `npm run dev:ai` (FastAPI :8000).
7. In another: `npm run worker` (background PDF processing; requires Atlas and Redis).

The API reports service configuration at `/api/v1/health`. The UI reports missing external setup. No credentials are included in the repository. Local uploaded PDFs are private files under `server/uploads/` and are excluded from Git.

## Commands

- `npm run dev`: client and API
- `npm run dev:ai`: AI parsing service (activate `ai-service/.venv` or use its uvicorn command)
- `npm run worker`: background processing worker
- `npm run build`, `npm run typecheck`, `npm test`
- `npm run check:mongodb` (read-only Atlas ping; requires MONGODB_URI)
- `npm run check:mongodb:dev` (read-only loopback ping; run with `MONGODB_DEV_FALLBACK=true`)
- `npm run dev:mongodb-fallback` (local MongoDB development service; bind 127.0.0.1 only)
- `npm run dev:local` and `npm run worker:local` (explicitly select the local database)
- `npm run check:redis`
- `docker compose up -d redis` (only if `npm run check:redis` fails and no `hirelens-redis` container exists)
- `ai-service/.venv/bin/python -m pytest ai-service/tests -q`
- `npm run test:ai-integration` (requires the FastAPI service and a loadable local model)

## Current MVP scope

Implemented: organization-scoped registration/login/logout/refresh, JWT httpOnly cookies, job CRUD and status close, candidate PDF upload, queued extraction and deterministic skill assessments, candidate profiles, comparison, job descriptions analysis endpoint, Gemini grounded interview-question integration, service health, and responsive recruiter workspace.

Parsing extracts contact details, skills, experience, education, projects, certifications, and achievements conservatively. Optional OCR handles scanned PDFs when the Python OCR packages and Tesseract/Poppler binaries are installed; otherwise scanned PDFs return a clear error. Local sentence-transformers similarity is computed from role-relevant skills, experience, and projects; candidate identity/contact/education fields are excluded. Deterministic required/preferred skill evidence remains separate, and semantic similarity is explicitly not proof of qualification.

External requirements remain: a reachable MongoDB Atlas URI for `cluster0.hbioqjf.mongodb.net/hirelens_dev`, and a Gemini key for question generation. Redis should be verified with `npm run check:redis`; do not start a duplicate named container if an existing service responds.

### Isolated database fallback

`MONGODB_URI` remains the Atlas source. The local `mongodb-memory-server` development service stores data only under ignored `server/.mongodb-data` and binds to `127.0.0.1:27018`. It does not start automatically or run in production. Opt into it only with the `dev:local` / `worker:local` commands. The Atlas check always tests `MONGODB_URI`; the separate `check:mongodb:dev` command tests the loopback database.
