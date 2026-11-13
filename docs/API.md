# API reference

All routes are under `/api/v1`; JSON errors have `{ "error": string }`. Authenticated routes require the httpOnly access cookie (refresh cookie rotates access tokens).

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API and external configuration status |
| POST | `/auth/register` | Create organization owner and account |
| POST | `/auth/login` | Authenticate |
| POST | `/auth/refresh` | Rotate tokens |
| POST | `/auth/logout` | Clear cookies |
| GET | `/auth/me` | Current user and organization |
| GET | `/dashboard` | Organization counts and recent candidates |
| GET/POST | `/jobs` | Search/list and create roles |
| GET/PATCH/DELETE | `/jobs/:id` | Get/update/close organization role |
| GET/POST | `/candidates`, `/candidates/upload` | Search/list profiles; multipart `resumes` PDF files |
| GET/PATCH | `/candidates/:id`, `/candidates/:id/archive` | Candidate details and archive |
| POST | `/candidates/:id/retry` | Requeue a failed resume when its private file remains available |
| GET/POST | `/assessments` | List or assess `{jobId,candidateId}` |
| GET | `/compare?ids=id,id` | Compare 2–5 tenant candidates and assessment evidence |
| GET/POST | `/interview-questions` | List or generate grounded questions `{jobId,candidateId?}` |

Pagination uses `page` and `limit` (max 100). AI service endpoints are `/health`, `/api/v1/parse-resume` multipart `file`, `/api/v1/analyze-job` JSON `{description}`, and `/api/v1/match` JSON `{job,candidateEvidence}` for local semantic similarity. Match requests intentionally accept role evidence only; contact, identity, and education are excluded. The endpoint keeps similarity separate from deterministic skill evidence and similarity is not proof of qualification. FastAPI exposes its OpenAPI UI at `/docs`.
