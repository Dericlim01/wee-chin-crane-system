# REPORT — build, run and code review (2026-11-18)

Environment: Windows 11, Node 24.21.0, Docker Desktop (started during this run). Nothing was committed. The configured `.env` database was never touched; all DB work used throwaway containers that have been removed.

## 1. Build and run results

| Check | Result |
| --- | --- |
| `npm run build` (tsc type-check of backend+frontend+tests, Vite build, server tsc) with `NODE_ENV=production` | **Pass** (128 modules; 24 asset chunks) |
| `npm run format:check` | **Pass** |
| DB-free tests: `transaction` + `job-dates` | **Pass** 12/12 |
| `test:environment-tools` / `test:recovery` / `test:release-tools` | **Pass** 12/12, 3/3, 4/4 |
| `npm run test:integration -- --disposable` (official runner, Docker) | **Fail** — 207/208 pass, 1 fail (see E1) |
| Same suite re-run on my own scratch Postgres 17 for failure detail | Same result: 207/208, same single failure |
| Migrations 001–015 on a fresh Postgres 17 | **Pass** |
| API (`:3000`) + Vite (`:5173`) started against scratch DB; `/api/health` 200 | **Pass** |
| Browser walk: sign-in, then 21 routes incl. `/vehicles/new`, `/vehicles/types`, `/jobs/new`, `/staff/accounts`, `/permissions`, `/audit-log`, unknown route | **Pass** — every page renders its heading, no JS errors, no console errors, no API errors in server log |

`/my-report` shows "Page access is restricted" for the test admin; that is expected (admin has no linked worker). I did not exercise create/edit flows (vehicles, jobs, work sessions) by hand in the browser; those are covered only by the 207 passing integration tests.

## 2. Errors

### E1 — Integration test is date-dependent and now fails (real bug in the test)
- Test: `audit pagination reaches older entries beyond the legacy 200-event window and preserves large IDs` — `tests/security.test.ts:46`.
- Symptom: `ids[0]` is `'546'`, expected `'9007199254740993'` (line 58).
- Cause: the fixture inserts the "newest" row with a hard-coded `created_at = '2026-11-18T00:00:00Z'` and assumes every other audit row is older. Earlier tests in the same run write real audit events stamped with `now()`. Since today is 2026-11-18, those rows are newer than the fixture, so ordering by `created_at DESC` puts them first.
- Impact: the official integration runner, and therefore `verify:release`, `verify:production` and the GitHub Actions `verify` job, will fail on every run from 2026-11-18 onward. The application code is not at fault.
- Fix suggestion: make the fixture timestamps far in the future (e.g. `2099-…`) or relative to `now()`, or delete existing audit rows first like the next test does.

### E2 — Tooling friction (not app bugs)
- `scripts/test-integration.mjs` failed instantly under Git Bash when Docker was not running ("failed during setup", no useful message; `result.json` only says `failedStage: setup`). The runner swallows the underlying error, so "Docker not started" is indistinguishable from other setup failures.
- `npm run test:integration -- --disposable` does not work from PowerShell 5.1 (the `--` is eaten, npm reports `Unknown cli flag --disposable`); run `node scripts/test-integration.mjs --disposable` there.
- The runner and `test-application.mjs` deliberately hide assertion bodies, so a failing test only reports counts (`fail 1`). Finding E1 required re-running outside the runner on a scratch DB.

## 3. Code smells and risks

Ordered roughly by value of fixing. Sizes: ~16.8k lines of TS/TSX in `backend/src` + `frontend/src`.

1. **Transaction handling is duplicated.** `shared/transaction.ts` (`inTransaction`) exists and is used by 5 modules, but 12 hand-rolled `BEGIN` blocks remain (jobs, work, documents, reminders, admin, reports) plus local `tx()` wrappers in breakdowns, jobs and repairs. Each re-implements commit/rollback/release error precedence that `transaction.test.ts` specifically guards. Risk of divergent behaviour and connection leaks.
2. **Fat route files mixing HTTP, SQL, business rules and presentation.** `work.routes.ts` (565 lines), `jobs.routes.ts` (554), `breakdowns.routes.ts` (478), `repairs.routes.ts` (330). Services/queries files exist per module but route handlers still hold the main logic (the docs admit queries "remain beside their route"). Hard to unit-test without a database.
3. **Loose typing in the riskiest code.** 36 `any` usages, concentrated in `jobs.routes.ts` (10), `work.routes.ts` (8), `work/components/WorkForm.tsx` (3), `reports.types.ts`. These are exactly the planning/reservation paths with advisory locks. Zod schemas exist, so inferred types (`z.infer`) could replace most.
4. **Permission/identity lookups are chatty.** `requirePermission` → `identity()` runs 3 queries per request (user, `security_settings`, `role_permissions`) and some handlers call it more than once. Fine at this scale, but cacheable per request.
5. **Dense, unformatted code outside `src`.** `scripts/*.mjs` (up to 312 lines / 34 KB, e.g. `verify-release.mjs`), `frontend/vite.config.ts` (single line), and `tests/*.ts` are written in a compressed style with multiple statements per line and are excluded from Prettier (`format` covers only `backend/src` and `frontend/src`). Hard to review; mixed styles in one repo. ~30 source lines in modules exceed 300 chars.
6. **Frontend has no tests and no cancellation.** No frontend unit/component tests; 87 `useEffect` calls and 0 `AbortController` uses, so fast navigation can set state from stale responses (the `api()` helper has no abort/timeout). `App.tsx` is 521 lines with 13 `useState` hooks acting as a god component. A module-level mutable `export let csrf` in `shared/api/client.ts` is global state.
7. **No linter.** Only Prettier + `tsc`. Nothing enforces `no-explicit-any`, hook dependency rules, unused code, or import cycles (the docs rely on convention to avoid circular barrels).
8. **Compatibility shims and doc drift.** `backend/src/{index,start,migrate,create-admin}.ts` are thin re-export shims; README, `docs/environments.md`, DEPLOYMENT.md still reference removed paths (`backend/src/app.ts`, `backend/src/migrate.ts`). Many large docs (VERIFICATION, ACCEPTANCE, ROADMAP, archive) carry historical status text that can mislead.
9. **Working tree is a very large uncommitted refactor.** The old flat files are deleted and the new module tree is untracked (`git status`); only 3 commits exist. The refactor is not in history, so it cannot be bisected or reviewed as a diff.
10. **Operational notes.** Session cleanup runs from a bare `setInterval` in `server.ts` with a swallowed generic error message; DB pool is fixed at `max: 10` with no `error` listener on the pool (an idle-client error can crash the process); the `.local/` evidence folder accumulates ~190 directories of old verification runs (git-ignored, but large).

### Positive findings
- Strong security baseline: server-side sessions in Postgres, CSRF via Origin + token with constant-time compare, helmet CSP, `no-store` on API, login attempt throttling (10 / 15 min), session invalidation by `session_version`, bcrypt, audit trail, fail-fast config validation, parameterised SQL throughout, no `dangerouslySetInnerHTML`, no `@ts-ignore`, no TODO/FIXME left in source.
- 208 integration tests with strict test-DB guards; backup/restore/deploy tooling is test-covered.
