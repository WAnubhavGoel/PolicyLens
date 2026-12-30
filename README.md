# PolicyLens

Preliminary screening and evidence-backed policy comparison for Indian private Health, Term Life, and Motor insurance.

> **Preliminary screening only.** Confirm terms, price and acceptance with the insurer.

## Current Status

Phases 0 through 5 are implemented.

## Prerequisites (WSL / Linux)

- Node.js `24` (pinned in `.nvmrc`) and `npm`
- A managed PostgreSQL 16 database with `pgvector` (Neon)

## Local Setup

```bash
npm install
cp .env.example .env
# Edit .env with:
# - DATABASE_URL (Neon pooled URL)
# - DIRECT_URL (Neon direct URL for migrations)
# - BETTER_AUTH_SECRET (openssl rand -base64 32)
# - BETTER_AUTH_URL=http://localhost:3000
# - CLEANUP_SECRET (random secret for POST /api/v1/internal/cleanup)
# - Optional: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
npx prisma generate
npx prisma migrate deploy
npm run catalog:validate
npm run catalog:seed
npm run ingest:dry-run
npm run ingest:run
npm run dev
```

Open `http://localhost:3000`.

## Key Endpoints (Through Phase 1)

- `GET /api/v1/health/live` — process liveness
- `GET /api/v1/health/ready` — Neon PostgreSQL + `pgvector` readiness
- `GET, POST /api/auth/[...all]` — Better Auth routes (anonymous guest + optional Google OAuth)
- `GET /api/v1/me` — current session summary
- `POST /api/v1/account/transfer` — accept or dismiss pending guest carryover (registered users only)
- `DELETE /api/v1/me/data` — immediate user-confirmed deletion (`{ "confirm": "DELETE" }`)
- `POST /api/v1/internal/cleanup` — bounded 24h guest/expired-record cleanup (`x-cleanup-secret` header)

## Verification Commands

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build
```

Automated test files were removed at the project owner's request.

## Repository Rules

- Keep secrets, `.env`, private records, and insurer PDFs (`data/pdfs/`) out of Git.
- Never place real database URLs or secrets in `.env.example`.
- Follow the phase plan in `docs/progress.md` and the coding guidelines in `AGENTS.md`.
