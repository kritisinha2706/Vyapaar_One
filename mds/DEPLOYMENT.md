# Deployment & Environment Guide — Vyapaar One (SS Associate)

This guide covers environment setup, local run commands, staging/production safety gates, and rollout checks based on [Architecture.md](Architecture.md), [Tally.md](Tally.md), and [Memory.md](Memory.md).

> **Important:** Live TallyPrime posting is **disabled by default** (`POSTING_ENABLED=false`). Do not enable live posting or fixture auth in production.

---

## 1. Environment Variables

### Backend API (`apps/api/.env`, copy from `.env.example`)

| Variable | Local dev / test | Production | Purpose |
|---|---|---|---|
| `APP_ENV` | `development` or `test` | `production` | Startup rejects `AUTH_MODE=fixture` and `IMPORT_MODE=fixture` outside dev/test. |
| `PORT` | `3000` | `3000` (or host-assigned) | HTTP listen port. |
| `DATABASE_URL` | `postgresql://postgres:<PASS>@localhost:5432/vyapaar_dev` | Managed Postgres URL (TLS) | Required in production. Never commit or log. |
| `TEST_DATABASE_URL` | `postgresql://postgres:<PASS>@localhost:5432/vyapaar_test` | Not used | Dedicated disposable DB for `pg.integration.test.js`. |
| `AUTH_MODE` | `fixture` | `verified` | Uses `createNeonTokenVerifier` (`NEON_AUTH_JWKS_URL`) in production. |
| `NEON_AUTH_BASE_URL` | Neon Auth URL | Production branch Auth URL | Expected JWT issuer (`iss`) for Neon Managed Better Auth. |
| `NEON_AUTH_JWKS_URL` | `<NEON_AUTH_BASE_URL>/.well-known/jwks.json` | Production branch JWKS URL | EdDSA public keys used by `createNeonTokenVerifier` when `AUTH_MODE=verified`. |
| `ALLOWED_ORIGINS` | *(optional; localhost auto-allowed)* | `https://app.example.com` | Comma-separated HTTPS web origins allowed by CORS in production. |
| `IMPORT_MODE` | `fixture` | `disabled` → `approved_reader` | Keep `disabled` until Phase 0 discovery confirms the Tally backup & reports. |
| `POSTING_ENABLED` | `false` | `false` | Keep `false` until separate written approval after backup reconciliation. |
| `STALE_AFTER_SECONDS` | `900` | Agreed SLA (positive int) | Marks dashboard stale when `now - cutoff > threshold`. |
| `STORAGE_BUCKET` | *(optional)* | Private bucket name | Private storage for weighbridge slips/proofs with expiring access links. |
| `REDIS_URL` | *(optional)* | Redis URL | Only needed once durable BullMQ worker jobs are enabled. |

With `AUTH_MODE=verified` (the default when unset), the API refuses to start unless `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL` are both absolute `https` URLs without embedded credentials or a fragment. `http://localhost` is accepted outside production.

### Office Web Dashboard (`apps/web/.env`, copy from `apps/web/.env.example`)

| Variable | Local | Production |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3000` | HTTPS API origin (e.g. `https://api.example.com`) |
| `VITE_NEON_AUTH_URL` | Neon Auth URL (`NEON_AUTH_BASE_URL`) | Production branch Neon Auth URL |

### Mobile App (`apps/mobile`, passed at build/run time)

| Dart define | Android emulator | Real device / Production |
|---|---|---|
| `API_BASE_URL` | `http://10.0.2.2:3000` | HTTPS API origin (e.g. `https://api.example.com`) |

---

## 2. Local Setup & Verification

```powershell
# 1. Copy env templates and add your PostgreSQL password
Copy-Item .env.example .env
Copy-Item apps/web/.env.example apps/web/.env

# 2. Install dependencies (root + web)
npm install
npm --prefix apps/web install

# 3. Apply PostgreSQL migrations (0001–0004) and seed synthetic dev data
npm run db:migrate
npm run db:seed

# 4. Run full checks
npm run lint
npm test
node --test apps/connector/test/*.test.js
npm --prefix apps/web test
npm --prefix apps/web run build
npm run verify:pack
node scripts/restore-check.js
Push-Location apps/mobile; flutter analyze; flutter test; Pop-Location
```

### Start Services Locally

```powershell
# Terminal 1 — API (http://localhost:3000)
npm run dev

# Terminal 2 — Office Web UI (http://localhost:5173)
npm --prefix apps/web run dev

# Terminal 3 — Flutter Mobile App
cd apps/mobile
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000
```

Health checks:
- `GET /health/live` → `200 { "status": "ok" }`
- `GET /health/ready` → `200 { "status": "ready" }` (or `503` if PostgreSQL is down)

---

## 3. Staging / Production Deployment Checklist

1. **Pre-deploy gates (must all be complete before live traffic):**
   - [ ] Phase 0 discovery completed on an **isolated TallyPrime backup company** ([Tally.md](Tally.md)).
   - [ ] Commercial policies signed off in [Memory.md](Memory.md) (stock deduction timing, price lock, excess weight variance, credit/tax rules, damage write-off).
   - [ ] Replace `503` PostgreSQL repo skeletons (`createPgOpsRepo`, `createPgFinanceRepo`, `createDealerAccessStore`) with real SQL implementations and run concurrency tests against Postgres.
   - [ ] Switch `AUTH_MODE=fixture` to `AUTH_MODE=verified` with `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL` set (`createNeonTokenVerifier` is wired in `apps/api/src/index.js`).
   - [ ] Register production web origin in Neon Auth (`neon neon-auth domain add https://<web-domain>`), configure custom SMTP in Neon, and provision `users` (`auth_subject`) + `memberships` rows for authorized users.
   - [ ] Configure private `STORAGE_BUCKET` with expiring access links for slips/proofs.
2. **Database & API:**
   - Provision managed PostgreSQL with automated backups and TLS.
   - Set production secrets in host secret manager (never commit `.env`), including `ALLOWED_ORIGINS=https://<web-domain>`.
   - Run `npm run db:migrate` (do **not** run `db:seed` in production).
   - Verify startup rejects `AUTH_MODE=fixture` / `IMPORT_MODE=fixture`.
   - Start with `IMPORT_MODE=disabled`, `POSTING_ENABLED=false`, then enable `IMPORT_MODE=approved_reader` for the **read-only backup-company pilot**.
3. **Web (`apps/web`):**
   - Build static bundle with `VITE_API_BASE_URL=https://<api-domain>` and `VITE_NEON_AUTH_URL=<production-neon-auth-url>`:
     `npm --prefix apps/web run build`
   - Deploy `apps/web/dist` to static hosting (HTTPS, SPA routing).
4. **Mobile (`apps/mobile`):**
   - Build release APK/AAB with `flutter build appbundle --dart-define=API_BASE_URL=https://<api-domain>`.
5. **Windows Office Connector (`apps/connector`):**
   - Install on office PC only after `S06` real Tally adapter is verified against the backup company.
   - Uses outbound HTTPS only with per-device credentials in protected local storage (never give the connector direct DB credentials).
6. **Restore Drill (`T29`) & Rollback:**
   - Restore DB + attachments into an isolated environment with `POSTING_ENABLED=false` and `IMPORT_MODE=disabled`.
   - Verify cutoff, movement sums, row counts, and proof digests match (`scripts/restore-check.js`).
   - If totals diverge during pilot, set `POSTING_ENABLED=false`, keep the last good read snapshot visible, and reconcile pending/unknown jobs before resuming.

---

## 4. Known Deferred Items (Outside Pilot Scope)

- GPS tracking, loyalty programs, AI forecasting, direct weighbridge hardware integration, multi-business subscriptions, and automated statutory filing ([Prd.md](Prd.md)).
