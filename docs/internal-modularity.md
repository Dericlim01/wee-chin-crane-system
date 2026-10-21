# Internal modularity — 20 October 2026

Historical Phase 3 completion record. Its ad-hoc _test command examples predate cluster attestation; use the current [environment/test commands](environments.md), not those historical invocations. Later verification is in [VERIFICATION.md](../VERIFICATION.md).

## Evidence, preservation and selected scope

Read the repository audit, reorganization record, README, roadmap, verification and current modules/test scripts. No applicable AGENTS.md was found in the repository or its ancestors. Main remains unborn (no HEAD), git ls-files is empty and all 90 existing non-ignored files match the completed reorganization's final hashes. All are owner files; no staging, commits, branch changes, resets or cleanups of owner data. Private current-layout snapshot: .local/modularity-056ea1ae-d50f-4bfb-931d-605dafea1175/original and manifest.json, restricted to operator/SYSTEM. Real .env is hash-checked only, never copied or printed. Earlier reorganization evidence remains historical.

Audit F6 identifies repeated infrastructure mixed into dense business handlers. Four ordinary read/write transaction wrappers in vehicles, maintenance, repairs and breakdowns independently repeat connection/BEGIN/commit/rollback/release. Extract just this resource lifecycle into backend/src/transaction.ts. The four modules retain their local authorization wrappers and all workflow code. This reduces repeated failure-path ownership without introducing controller/service/repository layers.

Affected source identified before edits: backend/src/{vehicles,maintenance,repairs,breakdowns}.ts, new backend/src/transaction.ts, new tests/transaction.test.ts. Documentation: this record, docs/shared-core-candidates.md, README, VERIFICATION and ROADMAP. No frontend, API contract, migration, dependency, deployment, permission or security-policy changes are selected.

## Existing contracts to preserve

- Connect once, BEGIN, run the callback on that same client, COMMIT, return its unchanged result, release exactly once after connection acquisition. All callbacks and audits finish before commit.
- A connect failure has no acquired client to release. BEGIN/callback/COMMIT errors attempt ROLLBACK, then release. Successful rollback rethrows the original object, retaining HttpError/SQL code/validation metadata for the existing Express handler.
- Preserve existing exceptional-error precedence: if rollback itself fails, that rollback error wins; a release exception in finally wins over either return or throw. This is characterization, not endorsement of error masking. Changing error precedence/discarding connections is a separate proposal.
- Vehicles: authorization after BEGIN; all row locks, versions, uniqueness/status/archive restrictions and audits remain in the callback.
- Maintenance: linked-vehicle/read/action authorization after BEGIN; record, part replacement and audit writes remain atomic; void/archive restrictions unchanged.
- Repairs: linked-vehicle/repair/action authorization after BEGIN; explicit status changes, case transitions, maintenance links and audits retain their locks/order.
- Breakdowns: existing preflight auth/visibility/parsing stays where it is; transactional auth, idempotency/advisory/vehicle locks, notification creation, triage/repair links and audits remain inside callbacks.
- Jobs/work booking lock ordering, report repeatable-read/read-only transactions, reminder try-lock/early commits, documents/admin/migration transactions are intentionally outside this small change. No common authorization or validation policy is inferred from superficially similar code.

## Verification plan

Use exact existing npm test, run test:recovery, run test:release-tools and run build commands through the documented Windows launcher. Integration suites erase fixtures and create suite-owned upgrade databases, so baseline/final runs use a fresh SCRAM-protected PostgreSQL 17 cluster and a complete temporary source/dependency copy without the real .env. No development/production data.

First complete the current 154-test baseline and build. Add and characterize the extracted lifecycle before wiring consumers, with focused fake-client fault injection covering every acquisition/query/release boundary and exact error identity/precedence. Then replace the four wrappers and rerun the full suite/build. Existing direct API tests cover authenticated/guest grants, CSRF, validation/response conflicts, versions/locks and part/audit/notification rollback. Review exact substitution diffs and byte-compare every unrelated original file. No lint script or CI is available. Actual results and cleanup are recorded below after verification.

## Implemented changes and compatibility evidence

- [transaction.ts](../backend/src/transaction.ts): one internal generic PostgreSQL lifecycle helper accepting the caller's pool and typed work callback; no singleton pool, HTTP/authorization/date/domain imports or runtime dependency added.
- [vehicles.ts](../backend/src/vehicles.ts), [maintenance.ts](../backend/src/maintenance.ts), [repairs.ts](../backend/src/repairs.ts), [breakdowns.ts](../backend/src/breakdowns.ts): retain original local transaction/authorization entrypoints, delegating only resource lifecycle. Every other line is byte-identical to the baseline; reversing the import/wrapper substitution reproduces each original file exactly. No validation, SQL, public response, permission, actor, lock or audit policy was normalized.
- [transaction.test.ts](../tests/transaction.test.ts): ten fake-client fault-injection cases, independent of any live database. Return identity, same-client work/audit order, HttpError/non-Error metadata, synchronous/asynchronous rejection, BEGIN/COMMIT/ROLLBACK/connect/release failure handling and pending-audit timing are characterized. These tests passed before the four consumers were wired.
- [shared-core-candidates.md](shared-core-candidates.md): actual consumers/API/dependencies, portability and test/migration prerequisites; browser/platform dependencies and separate proposals. No shared package or desktop interface is implemented. Similar UI helpers with different minute/second precision or empty-error formatting remain local.

## Checks actually performed

| Check | Result |
| --- | --- |
| Unchanged baseline: npm test | 154 passed, zero failed/skipped |
| Baseline recovery/release guards | 3 + 2 passed |
| Baseline npm run build | Frontend/backend/test type checks and production build passed |
| Characterization before consumer edits: focused tsx runner | 10 passed, zero failed/skipped |
| Characterization standalone tsc --noEmit | Passed |
| Final npm test | **164 passed** (154 existing + 10 lifecycle), zero failed/skipped |
| Final recovery/release guards | **3 + 2 passed** |
| Final npm run build | **All type checks and frontend/backend production build passed** |
| Exact wrapper diff and byte-level preservation review | Four import/lifecycle substitutions only; 83 unrelated original files unchanged, including all frontend, original tests, SQL, dependencies/lockfile, authentication, specialized transactions and deployment/recovery configuration; .env unchanged |
| Documentation/source links and final inventory | Checked before completion; seven original files changed, four new files, 94 current non-ignored files; all original owner files accounted for |

The existing real-PostgreSQL/HTTP/session suite exercises direct authenticated/guest authorization denials, login-required rules, CSRF/Origin, validation/status/error bodies, uniqueness, stale edits/concurrent transitions, pending breakdown/active repair restrictions, scoped audit histories and actual atomic rollback on part/audit/notification failures. Its booking, own-work/account-link privacy, dates/reports/CSV and migration-preservation tests also remained passing. This is regression evidence for covered contracts, not an exhaustive security certification.

Guarded editing initially stopped on mixed LF/CRLF lines in two source modules; no test was run or credited for that incomplete edit. Completed the exact substitutions without a formatting sweep, verified the earlier two edits against the snapshot, and only then ran the passing final suite.

Evidence: `.local/modularity-056ea1ae-d50f-4bfb-931d-605dafea1175/baseline-results.json`, `characterization-results.json`, `refactored-results.json`, `replacements.json` and `cleanup.json`. Tests/builds used a complete temporary application/dependency copy and a fresh loopback, password-authenticated PostgreSQL 17 cluster. No .env was copied, no real development/company database was used, and secrets stayed out of argv/output. The owned cluster was stopped and its exact temporary source/dependency/database/password directory removed. Current-layout originals/results remain ignored with restricted operator/SYSTEM access. Development storage/output and earlier evidence remain intact.

## Exact commands and remaining limits

Working Windows launcher: `node D:\nodejs\node_modules\npm\bin\npm-cli.js`. Existing root commands/startup locations are unchanged; no migration or dependency installation is required by this change. In a private source copy with TEST_DATABASE_URL pointing only to an independently created disposable _test database:

```powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
# Focused characterization: no database required.
node node_modules/tsx/dist/cli.mjs --test --test-concurrency=1 tests/transaction.test.ts
node node_modules/typescript/bin/tsc --noEmit
```

No lint command or CI exists. Fresh Docker/HTTPS/restore, visual browser, ARM64/native Pi or physical-phone tests were not run for this refactor. The reorganization's prior amd64 Docker/restore result is earlier evidence for that source; historical ARM64 exec-format failure and later emulated image/probe evidence remain unchanged. Full ARM64 stack, native Pi, LAN/VPN/DNS/firewall, trusted certificates/renewal, reboot/power/storage, off-device recovery and company/phone acceptance remain pending. No production-readiness claim.

For rollback, use this phase's current-layout original snapshot after checking for later owner edits; restore only the four selected source modules, remove the new helper/test only after references are removed, and rebuild. No database rollback, branch reset or volume cleanup is needed. The older reorganization rollback guard deliberately rejects this newer file inventory; do not bypass it. Main remains unborn/untracked and versioning requires separate owner authorization.

CI/versioned baseline, connection-error diagnostic policy, DB-role separation, remaining measured UI/date reuse and published-package adoption are separate proposals in the candidate inventory. No Phase 4, commit, push, publication or deployment.
