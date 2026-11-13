# Architecture and privacy model

```text
React/Vite (:5173) ── cookie-authenticated REST ──> Express (:5500 workspace / :5000 default) ──> MongoDB Atlas or explicitly selected loopback dev DB
                                                       │
PDF upload -> private local file -> BullMQ/Redis -> worker -> FastAPI/pypdf (:8000)
                                                       ├── deterministic skills/evidence assessments
                                                       └── Gemini API (interview questions only)
```

Express derives organization scope from the verified access token. Every organization-owned read and write query includes the authenticated organization id; request body organization ids are ignored. Passwords are bcrypt hashes. Access/refresh tokens are httpOnly, SameSite=Lax cookies. Secrets remain server-side.

PDFs are MIME, extension, magic-byte and size validated and stored outside public static paths. The parser treats PDF contents as untrusted data and performs extractive parsing only. Sensitive text is not logged. Assessments compare declared required/preferred skills with extracted text/profile evidence and explain missing evidence and uncertainty. There is no automatic reject or hire action.

## Limitations

The parser uses pypdf and conservative section/date extraction; uncertain fields remain null. Optional OCR requires Python OCR packages plus system Tesseract and Poppler. Local sentence-transformers similarity is lazily loaded; deterministic matching evidence is kept separate, and similarity is not treated as proof. The Gemini integration is limited to interview questions. Redis must be configured and reachable for background work. Atlas is production/default storage; an explicit, loopback-only memory-server fallback is available for development, never auto-selected.
