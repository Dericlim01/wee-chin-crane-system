# Repository audit — 19 October 2026

Path note (20 October): frontend/backend source links below now point to relocated files. The observations, original-tree examples and reported results remain the 19 October audit; see [restructuring.md](restructuring.md) for subsequent work.

Audit before restructuring, not a new application or a continuation of business-feature development. No application source, dependencies, schema, deployment configuration, real environment files, Git index or branches were modified. This is the only persistent repository file created. No push, publication, deployment or repository-improvement Phase 2 was performed.

## 1. Identity, instructions and preservation

The remembered path `D:\GitHub\wee-chin-crane-system` no longer exists. The inspected project is `D:\GitHub\company-system\wee-chin-crane-system`, confirmed through its registered project location and files. No applicable AGENTS.md was found in this repository or D:\, D:\GitHub and D:\GitHub\company-system. README, ROADMAP, VERIFICATION, DEPLOYMENT, RECOVERY and ACCEPTANCE were inspected alongside implementation and verification scripts.

| Item | Observed now |
| --- | --- |
| Branch | main; unchanged |
| HEAD | Unborn: git rev-parse --verify HEAD fails; no HEAD commit |
| Index | git ls-files returns zero tracked files |
| Existing user changes | 88 non-ignored untracked files before this document; all application/configuration/documentation files are untracked |
| Tracking configuration | branch.main.remote=origin; branch.main.merge=refs/heads/main; no fetch or remote URL disclosure |
| Other refs | Codex internal snapshots exist, but are not a reviewed application release on main |
| Ignored local material | .env, node_modules, dist, .local, certificates and dumps; secret values were not printed |

Existing user changes include src/, server/, migrations/, nginx/, scripts/, tests/, root package/TypeScript/Vite/Docker/Compose files, environment examples and Markdown documents. None were staged, committed, reverted, overwritten or removed. There is currently **no tracked application source/configuration to inspect**: this audit describes the actual working tree, not a commit or clean checkout.

Read-only fingerprint of the 88 original non-ignored files: `19b30e820f0d61e01a1262d91970052549ceb5b5e8fbd9c1fe0fffb188c216a3`. Calculation: SHA-256 of JSON containing sorted `[relativePath, SHA256(fileBytes)]` pairs from git ls-files --others --exclude-standard -z, excluding this audit document. This identifies the inspected files without replacing a commit. Baseline verification separately compared source/configuration/documentation bytes, including a hash-only real .env check, before/after its isolated checks: unchanged.

Initial sandbox Git inspection failed at the relocated directory. Appropriate read-only filesystem access established the state above; no Git configuration was repaired or changed.

## 2. Structure and stack

```text
package.json / package-lock.json      one private npm package; no workspaces
src/                                 React screens, API client, plain CSS
server/                              Express app, business modules, SQL, CLIs
migrations/                          PostgreSQL SQL, 001 through 011
scripts/                             development, guards, recovery, rehearsals
nginx/                               TLS/static proxy configuration and helper
tests/                               10 TypeScript suites and 2 JavaScript suites
Dockerfile / compose*.yaml            production images/orchestration; dev DB
README.md + operational/history docs  currently at root
node_modules/, dist/, .local/, .env   pre-existing ignored local material
```

No frontend/, backend/, deploy/ or docs/ existed before this audit. No CI configuration, including .github/workflows, was found. No workspace, internal shared-package dependency, desktop manifest, Tauri or Electron runtime is declared. The transitive electron-to-chromium browser metadata dependency is not an Electron application.

[package.json](../package.json#L1), [lockfile](../package-lock.json), [Vite](../frontend/vite.config.ts) and [TypeScript](../tsconfig.json) confirm:

- React/Vite/TypeScript SPA; strict checking, frontend Bundler resolution and backend NodeNext compilation. No SSR, URL router, Redux/Zustand, Axios or component framework is declared.
- Express 5, Zod 4, node-postgres, bcryptjs, express-session/connect-pg-simple and Helmet. One API process includes lightweight background evaluation; no microservices/message broker.
- PostgreSQL 17. Preserve this database engine; SQLite or another engine is not an ordinary restructuring recommendation.
- npm, lockfileVersion 3 and one root lockfile. Root dependency declarations agree with the lockfile. No engines/packageManager fields or lint/format scripts exist.
- Node observed: 24.21.0. Seven checked installed versions match their lock entries: React 19.3.0, Vite 7.3.7, TypeScript 5.9.3, Express 5.2.1, pg 8.23.1, Zod 4.6.5, Helmet 8.3.0. A clean npm ci or advisory scan was not performed.

### Frontend architecture

[main.tsx](../frontend/src/main.tsx#L1) mounts React from root index.html. Navigation uses local page state/buttons and selected IDs/callbacks, not URL routing. Refresh/deep links/back-forward do not preserve feature routes. Preserve this behavior during moves; introducing a router is a separate product decision.

Main owns session/account/admin state. Feature screens use local hooks and lazy/Suspense entrypoints, with cancellation/debounce where implemented. [api.ts](../frontend/src/api.ts#L1) centralizes same-origin JSON fetch, cookies, in-memory CSRF and typed errors. Reports separately fetches authorized CSV using blob/anchor download. No persistent browser token store, offline DB, service worker or continuous GPS tracker was found.

Vehicles composes Documents, Maintenance, Repairs and Breakdowns; Jobs composes Work and owns the Workers screen. These are real feature relationships. Reusable code includes the API/error wrapper, vehicle error hook, date/duration helpers and CSS classes. Forms, selectors, pagination, types and notices are mainly local, sometimes duplicated; there is no design-system package.

Auth refreshes /api/session and supports login/logout plus administrator-controlled guest operation. Permission-based navigation is backed by server checks. Guest mode still allows admin sign-in. Session/access errors refresh authorization; hiding a button is not the security boundary.

## 3. Confirmed functionality and backend boundaries

Implementation was inspected before identifying gaps. All 154 existing integration tests passed freshly; this corroborates covered cases, not every UI/deployment interaction.

| Implemented scope | Source evidence | Existing coverage |
| --- | --- | --- |
| Accounts, five roles, configurable grants, guest policy, PostgreSQL sessions, final-admin protection, security/account audit, private bootstrap | [app.ts](../backend/src/app.ts#L26), [create-admin.ts](../backend/src/create-admin.ts#L1), main.tsx; 001 | security.test.ts |
| Crane/vehicle register, optional registration/capacity, unique IDs, filters/pages, versions, archive/restore and history | [vehicles.ts](../backend/src/vehicles.ts#L60), Vehicles.tsx; 002 | vehicles.test.ts |
| Document applicability, terms, corrections, renewals and predecessor history; seeded PMA/PUSPAKOM/road tax | [documents.ts](../backend/src/documents.ts#L20), Documents.tsx; 003 | documents.test.ts |
| Persistent expiry milestones, restart-safe evaluation, personal reads and manual WhatsApp preparation | [reminders.ts](../backend/src/reminders.ts#L17), Reminders.tsx; 004 | reminders.test.ts |
| Completed maintenance, historical exact part lines/units, corrections and reasoned voids | [maintenance.ts](../backend/src/maintenance.ts#L13), Maintenance.tsx; 005 | maintenance.test.ts |
| Multiple repairs, progress/transitions, explicit vehicle status, completion/cancellation, maintenance links and status/archive restrictions | [repairs.ts](../backend/src/repairs.ts#L17), Repairs.tsx; 006 | repairs.test.ts |
| Worker/guest breakdowns, idempotency, own/all access, clarification/triage/repair linking and notifications/reads | [breakdowns.ts](../backend/src/breakdowns.ts#L21), Breakdowns.tsx; 007 | breakdowns.test.ts |
| Independent workers/account links, draft/scheduled/cancelled jobs, snapshots, reservations/conflicts, day/week agenda, own assignments, Needs review | [jobs.ts](../backend/src/jobs.ts#L23), Jobs.tsx; 008 | jobs.test.ts |
| Own/office work sessions, historic records, corrections/voids, overlaps, captured ownership, retry keys, append-only explicit locations | [work.ts](../backend/src/work.ts#L25), Work.tsx; 009/010 | work.test.ts |
| Daily/worker/own reports, controlled CSV, Malaysian splitting/clipping, full-filter totals, distinct counts, provisional running work and historical snapshots | [reports.ts](../backend/src/reports.ts#L26), Reports.tsx, report-duration.ts; 011 | reports.test.ts |
| Logical backup/restore, checksum manifests, scoped retention, recovery-session invalidation and isolated HTTPS release verifier | [backup.mjs](../scripts/backup.mjs#L1), [restore.mjs](../scripts/restore.mjs#L1), verify-release.mjs | recovery-tools.test.mjs; release-tools.test.mjs; historical Docker evidence |

Roadmap-consistent exclusions: no payroll/overtime/attendance judgments, approvals, job-completion workflow, uploads, inventory/purchasing, recurring jobs, automatic WhatsApp delivery, phone push, continuous tracking or offline sync. Do not add them during restructuring. Document types are extensible in SQL; no separate custom-type catalogue administration UI/API was found.

app.ts assembles middleware, auth/admin routes and feature installers. Modules combine Zod schemas, routes, SQL, transactions and audits; no ORM or separate service/repository layer exists. They receive permission/audit callbacks and relevant injected clocks. Validation/conflicts, JSON/size errors, safe generic failures and API 404s are handled explicitly.

Preserve the concurrency topology. Jobs/work share advisory lock 842096, then ordered vehicle/worker/job/session locks. Repair, breakdown and generic status/archive mutations coordinate on vehicle locks. Generic edits enforce pending breakdown and active repair restrictions. Many rules have database constraints, but arbitrary SQL does not acquire the application booking locks; do not describe all overlap protection as exclusion constraints.

Own jobs use current account-worker links; private work/reports use captured owner_account_id. These intentionally differ. Generic shared authorization or DTO extraction must not replace historical ownership with current directory linkage.

## 4. Deployment, database and recovery

```mermaid
flowchart LR
  Browser[Office / worker browser] -->|intended private HTTPS LAN or VPN| Web[Nginx / static Vite assets]
  Web -->|same-origin API / one trusted proxy| API[Express]
  API --> DB[(PostgreSQL 17)]
  Migrate[One-shot migrations] --> DB
  Recovery[Host Node tooling] -->|Compose exec pg_dump / pg_restore| DB
```

This is repository configuration, not an inspected live company deployment.

- [Dockerfile](../deploy/Dockerfile#L1) uses Node 24 to npm ci, type-check/build and prune development dependencies. API runs as node; web uses unprivileged Nginx UID 101. Frontend assets are static. No amd64 platform is forced.
- [compose.yaml](../compose.yaml#L1): healthy DB gates migrations; migration success gates API; API health gates web. [start.ts](../backend/src/start.ts#L1) also migrates before listening on restarts. npm start/dev use index directly and rely on the documented separate migration command; preserve that distinction.
- Only web publishes required PRIVATE_BIND_IP and HTTPS_PORT (default 443) to 8443. API 3000 and DB 5432 are not host-published. Default project bridge/service DNS is used; no company DNS/VPN service is configured.
- DB_VOLUME_NAME selects persistent storage: changing it selects another database. Preserve it and project identity during moves. Certificates mount read-only; web has tmpfs /tmp. API/web are read-only, capability-dropped and no-new-privileges. Logs rotate at 10 MB x 3. No privileged mode/socket mount.
- [Nginx](../deploy/nginx/default.conf#L1) checks hostname, uses TLS 1.2/1.3, serves SPA/static assets, overwrites forwarded protocol/client-IP, adds security headers and provides loopback health. Express trusts one proxy hop and uses production Secure/HttpOnly/SameSite=Lax cookies. Do not publish API or add proxies silently.
- Host API/CLI commands explicitly load env files; Compose injects runtime settings. Real env files were not printed/copied. Certificates, storage and backup paths are operator configuration, not frontend assets.
- [compose.dev.yaml](../compose.dev.yaml#L1) is a separate local DB with loopback 5432 and separate volume. Vite binds loopback/proxies API; shared server/index.ts binds 0.0.0.0 even outside Docker. Development HTTP depends on documented firewall/private-data assumptions.

[migrate.ts](../backend/src/migrate.ts#L1) reads root-relative migrations/, sorts SQL filenames, takes advisory lock 842091 and applies SQL/ledger transactionally. Eleven migrations create 31 application tables including the ledger, plus session/login_attempts. Ledger records names/times, not content hashes; no automatic down migrations.

Relationships cover users/roles/grants; vehicles/document settings/renewal terms; reminders/reads; maintenance/parts; repairs/progress/maintenance links; breakdowns/notes/notifications/reads; workers/jobs/snapshots/reservations; work/locations/retry keys; audits. Constraints include normalized case-insensitive IDs, one current term, same-vehicle links, dates/positive quantities, unique running work and append-only/immutable history. Calendar fields use DATE; events use timestamps; business calculations use Asia/Kuala_Lumpur.

Recovery streams PostgreSQL custom archives, validates matching major versions/SHA-256/size/readability and prunes only recognizable valid tool backups. Restore accepts only a new fleet_restore_* database and refuses existing targets. Restored sessions/login attempts are deliberately cleared; accounts and personal reads remain. Passwords are not argv. Operators must sign in again, not restore old cookies.

RECOVERY describes off-device copies, separate secret/certificate recovery, scheduling/monitoring and microSD-to-SSD procedures. These are runbooks, not proof company scheduling, off-device recovery, certificate renewal or storage migration has occurred.

## 5. Ranked findings

Priorities distinguish existing limitations, earlier deployment gates and risks introduced by moving files. No unverified exploit is asserted.

| ID / priority | Evidence / finding | Recommended response and classification |
| --- | --- | --- |
| F1 / High | No HEAD, zero tracked files, 88 untracked existing files. No reviewed release or normal commit rollback point. | Confirmed repository/release defect. Obtain owner review and authorization for a secret-free baseline before tracked moves. Do not auto-stage everything or assume internal snapshots are releases. No commit made here. |
| F2 / High | Compose API and migrations share the initialized fleet DB credential; migrations create objects as that role. README acknowledges runtime schema ownership. | Confirmed privilege-separation gap, not demonstrated compromise. Plan distinct migration/runtime/backup roles and prove grants before live use. Separate security work from mechanical moves; retain PostgreSQL. Live grants were not queried. |
| F3 / High | ROADMAP/ACCEPTANCE retain native Pi, real LAN/VPN/firewall/DNS, certificate trust/renewal, reboot/storage/power, off-device recovery and staff acceptance gates. | Recorded release gates, not missing business modules. Assign operators/owners; workstation or historical emulation results are not production readiness. |
| F4 / Medium | No CI, lint/format scripts, engines or packageManager declaration; verification is manual despite substantial tests. | Confirmed maintenance gap. After F1, introduce provider-appropriate CI with Node 24, disposable PostgreSQL 17, existing tests and build. Any new lint policy is a separate approved change. |
| F5 / Medium | README/deployment still cd to the absent old D:\GitHub\wee-chin-crane-system path. Migration, build, test and script readers depend on root CWD/layout. | Existing documentation defect plus restructuring risk. Make onboarding portable; update every consumer together. Do not move real env files, storage or certificates. |
| F6 / Medium | Dense long-line JSX/SQL/transaction code; repeated type/any shapes, timestamps, selectors, notices and authorization callback signatures. Main owns all admin views; Jobs owns Workers. | Confirmed maintainability limitation, not broken behavior. Preserve feature boundaries; separate formatting/extraction from moves. Avoid broad abstraction rewrites. |
| F7 / Medium | migrate.ts tracks filenames only; edited applied SQL is silently skipped. README relies on immutable migration policy. | Existing integrity limitation. Preserve SQL names and bytes in restructuring; consider CI/release checksums later without rewriting applied SQL. |
| F8 / Medium | Outside Docker, index.ts binds 0.0.0.0 and development uses HTTP/non-Secure cookies. Private production exposure differs correctly. | Confirmed development assumption, not evidence of public deployment. Review explicit loopback/container binding separately; preserve documented host firewall requirements. |
| F9 / Low | Job/resource/work views perform per-record eligibility/snapshot/location queries. Report queries are already bounded/snapshot-consistent. | Observed query shape; scale impact unmeasured. Profile before optimizing. No caches, materialized reports or new services needed for moves. |
| F10 / Low | /api/workspace still advertises Phase 4A, UI Phase 6C, package version 0.1.0. | Confirmed release metadata drift, not missing later functionality. Choose a single release identity after the versioned baseline. |

Controls confirmed in source and relevant passing tests: bcrypt cost 12/bounded password validation; interactive bootstrap/no public registration; live role/account/session-version checks; final-admin serialization; exact Origin and timing-safe session CSRF; login rotation/logout invalidation; parameterized values/allowlisted query shapes; own-record/history/export privacy; transactional business/audit writes; safe errors; CSV formula protection; explicit guest attribution. Preserve these controls. This is not a complete penetration test or online dependency-advisory/CVE assessment.

## 6. Proposed boundaries, final layout and move map

Current src/ + server/ is suitable for one application. Naming alone is not a defect. If the proposed boundaries are adopted, retain a **single npm package/lockfile** initially; do not infer workspaces or shared packages exist.

| Proposed boundary | Current equivalent | Assessment |
| --- | --- | --- |
| frontend/ | src/, index.html, Vite config | Useful explicit browser boundary; conditional mechanical move. Preserve local navigation, same-origin /api, CSS and lazy loading. |
| backend/ | server/ | Useful Node-only boundary. Preserve domain modules, permissions and locking; service-layer refactoring is separate. |
| deploy/ | root Dockerfile/Compose and nginx/ | Useful for image/proxy assets. Keep root Compose entrypoints for operator/recovery/path compatibility. |
| docs/ | Root operational/history Markdown files | Useful consolidation. This audit creates only docs/repository-audit.md; keep root README as onboarding and historical results dated. |
| CI | None found | Nothing to move. Introduce provider-appropriate verification after a reviewed baseline; keep provider-required entrypoints in standard locations. |

Conditional recommended structure:

```text
README.md
package.json / package-lock.json        one root npm package
compose.yaml / compose.dev.yaml        stable operator entrypoints
.env.example / .env.deploy.example     templates; real secrets external/ignored
tsconfig.json / tsconfig.server.json   root orchestration configs
frontend/
  index.html
  vite.config.ts
  src/                                existing screens/client/CSS
backend/
  src/                                existing server modules and CLIs
migrations/                           unchanged names/SQL bytes
scripts/                              stable operator/development commands
tests/                                existing integration/tool suites
deploy/
  Dockerfile
  nginx/
docs/
  DEPLOYMENT.md / RECOVERY.md
  ROADMAP.md / VERIFICATION.md / ACCEPTANCE.md
  repository-audit.md
# provider-required CI location, if later approved
```

Keep dist/server and dist/client output paths initially. Root migrations and scripts are deliberate: unnecessary relocation adds database/CWD/operator risk. Fully nesting migrations or all Compose files offers little immediate benefit relative to compatibility cost.

### Incremental moves and affected consumers

These are future changes; no row authorizes moving persistent data.

| Order / move | Consumers to update together | Compatibility gate / benefit |
| --- | --- | --- |
| 0. Reviewed baseline and automated checks | Owner-selected files/ignore rules, safe CI database and provider | Required before git moves; preserve user changes/secrets and enable actual rollback/release identity. |
| 1. Operational/history Markdown to docs/ | README/cross-links, old workstation examples, release/recovery references; optional root link stubs for bookmarks | Portable current instructions; retain historical evidence/dates. This audit's source references describe the pre-move tree. |
| 2. src/ to frontend/src/; index/Vite config to frontend/ | Vite root/output/proxy, root package commands, scripts/dev.mjs, TS includes, report-duration test import, Docker COPY paths | Preserve /api, host/port, imports/CSS, source links and dist/client. Do not copy backend .env into frontend or add a router/store. |
| 3. server/ to backend/src/ | migrate/admin/dev paths, scripts/dev.mjs, all ../server test imports, TS include/rootDir, Docker COPY/build inputs | Preserve NodeNext .js imports, CLI basename checks, dist/server, container start.js migration gate and root migration CWD. No SQL/authorization/audit/lock logic changes. |
| 4. Dockerfile/nginx to deploy/ | Root Compose build.dockerfile with root context, COPY sources, buildx -f commands, docs and future CI | Preserve root compose names, services, project/DB_VOLUME_NAME, ports, mount targets, logs/health/security, env/certificate resolution. Never select empty storage through a path move. |
| 5. Optional narrow helpers/local UI | Pure exports, compilation boundaries, parity tests, own/office DTO privacy | Extract only demonstrated duplicate consumers; no broad package/auth refactor in a mechanical move. |

Jobs -> work and vehicles -> repair/breakdown are sensitive business edges. Do not replace transactional checks with UI-only eligibility, unsynchronized prechecks or blanket authorization. Test Docker contexts, CI/import paths, migration readers and backup COMPOSE_FILE/--env-file/project conventions from the documented working directory. Keeping root package/config/Compose/migrations/scripts is intentional, not an incomplete monorepo conversion.

## 7. Baseline commands, fresh results and blocked checks

Commands were discovered from package.json, scripts and operational docs; no lint command was invented.

| Existing command | Destination / effects | Executed now |
| --- | --- | --- |
| npm test | Destructive fixture truncation, migrations and suite-owned upgrade databases; TEST_DATABASE_URL must end _test | **154 passed**, zero failed/skipped; fresh isolated PostgreSQL 17 |
| npm run test:recovery | Temporary fake archives; unsafe targets/config/secret-output guards fail before DB operations | **3 passed** |
| npm run test:release-tools | Child invocation/env guards reject before resources are created | **2 passed** |
| npm run build | tsc --noEmit, Vite build, backend tsc emit | **Passed**, frontend/backend/test type checks and production output; only in temporary copy |
| node --check for scripts/*.mjs and tests/*.mjs | Parse only; no script body/DB operations | **All 9 passed** |
| docker compose --env-file <empty temporary file> -p fleet-audit-config-only -f compose.yaml config --quiet; repeat for compose.dev.yaml | Dummy child settings, no real .env, daemon or resources | **Both syntax validations passed** |
| npm run verify:release | Inspected: unique project/volume, loopback HTTPS 9443, disposable DB/certs/fixtures, backup/restore and cleanup; writes ignored evidence | **Not run**: Docker engine stopped/unavailable |
| npm run migrate / admin:create / dev / start; production backup/restore | Mutates selected data, starts app/background writes or creates backups | Not run against development/company destinations |
| Lint, clean install, advisory scan | No lint script; npm ci would replace dependencies; online advisory scan separate | Unavailable/not performed; no dependency install |

The working Windows launcher is `node D:\nodejs\node_modules\npm\bin\npm-cli.js`; append `test`, `run test:recovery`, `run test:release-tools` or `run build`. Integration tests require an independently disposable PostgreSQL database and TEST_DATABASE_URL. A suffix is not proof of disposability. These commands are not authorization for production changes.

Fresh checks used a private temporary source **and complete dependency copy**, not symlinks to live output. No real .env was copied. Installed PostgreSQL tools initialized a separate password-authenticated cluster at 127.0.0.1:50733, with `fleet_audit_8664d38958ce4f76a7f25d96db7ac8d5_test` and suite-owned upgrade databases only. Credentials stayed in private temporary material/child environments, never printed or passed in argv. No dependency installation or system software change occurred.

The first runner hung on pg_ctl's inherited Windows output pipe after its audit server started. Only that owned cluster was stopped; no application result was counted. Corrected startup stdio handling then completed every check. Final source inventory was unchanged, audit cluster stopped, and exact temporary source/dependency/data/password directory removed. Existing development storage/services were not used as fixtures. Build outputs stayed outside the working copy.

### Evidence layers

- **Inspected now:** implementation, permissions/ownership/locks, validation/errors, migration constraints, layouts and deployment/recovery scripts.
- **Executed now:** 154 application tests, 3 recovery guards, 2 release guards, production build/type checking, nine JS syntax checks and both Compose syntax checks. These HTTP/session integration tests are not a fresh visual browser or Nginx TLS rehearsal.
- **Earlier reported only:** VERIFICATION Phase 7A, 10 October, reports then-current x86 images/HTTPS runtime/31-table restore and emulated ARM64 API/web builds/Node/Nginx probes. It retains the older ARM64 exec-format failure historically. Those images/containers/restores were not recreated or recertified here.
- **Pending now:** Docker client 28.3.2 is installed but the engine pipe is absent. It was not started. Image/runtime/Nginx TLS/current-release restore/full ARM64/Pi checks were not rerun. Native Pi, actual LAN/VPN/firewall/DNS, trusted certificates/renewal, reboot/power/storage, off-device recovery, physical-phone GPS/manual WhatsApp and staff acceptance remain gates. No staff approval is inferred.

## 8. Shared-core candidates and desktop constraints

No shared-core package is declared/imported here. A sibling project is not evidence of dependency integration. Keep one root npm package unless a real multi-consumer extraction is separately justified.

| Candidate | Existing consumers | Compatibility prerequisites |
| --- | --- | --- |
| Malaysian calendar/date/status functions | server/document-dates.ts; document labels; job/work datetime conversion; report defaults | Pure functions/injected clocks; DATE strings distinct from instants; +08:00 editing and IANA boundaries; browser/Node parity tests |
| DTOs, states and permission-name contracts | Repeated Vehicle/Job/Work/Report/Page/Error types/labels in src/server | Separate own/office/public projections; JSON dates, precision and versions; no password hashes/private SQL rows/actor data or baked role grants in browser exports |
| Field validation | Zod module inputs; UI quantities, readings and coordinate limits | Extract only pure schemas; backend remains authoritative for live grants/login/guest rules; measure browser bundle cost |
| Duration/CSV primitives | src/report-duration.ts; server/reports.ts | Rounding/formula-protection fixtures; server still authorizes/selects complete exports. Do not move report SQL/ownership to clients |
| Transport and repeated UI feedback | src/api.ts and local notices/pagers/selectors | Fetch/base-origin/download adapters if needed; preserve cookies, CSRF, retained validation/conflict values and access refresh |

Current backend candidate files can transitively import pg, Express, Node crypto or process.env. They are not directly browser-safe imports. Define narrow pure ESM entrypoints first, with compiled .js/.d.ts exports compatible with NodeNext and Vite. Avoid aliases runtime Node cannot resolve. Transactions, locks, secrets, session identity, authorization, audits, background evaluation and recovery remain server-side.

Future desktop constraints, without adding a desktop framework:

1. Relative /api, Secure cookies, exact APP_ORIGIN/CSRF, CSP and single-proxy trust assume same-origin trusted HTTPS. A file/custom-scheme WebView cannot simply call the API unchanged. Do not disable TLS/CSRF or use wildcard origins as a shortcut.
2. Evaluate a thin client of the private HTTPS service first. It still needs company DNS/VPN, certificate trust, controlled navigation and backend authentication. Do not embed DB/admin/session secrets or direct PostgreSQL access in a desktop bundle.
3. Browser/WebView dependencies include crypto.randomUUID, explicit navigator.geolocation permission, Intl/Date, DOM/FormData/scrolling and blob/anchor CSV downloads. External manual WhatsApp links and download destinations need explicit adapters/permissions/regressions. Geolocation is user-provided, not verified attendance.
4. Packaging does not add offline sync, native storage, background tracking or an updater. Do not replace PostgreSQL with a local engine during layout work; no Tauri/Electron/Rust/framework dependency is proposed now.

## 9. Proposed repository-improvement Phase 2 and rollback

This is a new repository-improvement Phase 2, **not** historical business Phase 2.

First obtain owner authorization for a reviewed baseline of the existing untracked application, introduce CI for existing preservation checks, and consolidate current documentation. Then perform the frontend, backend and deploy-asset moves in the map as separate small reviewed changes, keeping root package/lockfile/Compose/migrations/scripts and runtime output paths. Stop at a failed boundary. Do not combine business features, router/state/framework changes, shared-package publication, DB-role hardening, dependency upgrades, formatting sweeps or schema changes with moves.

Boundary acceptance: unchanged business/API/permission/ownership/audit/date/CSV behavior; all 154 integration and five tool tests pass; type/build pass; old operator commands have a tested equivalent or compatibility entrypoint; applied SQL filenames/bytes unchanged; Docker build/start/HTTPS/restore and ARM64 repeated where available. CI is not native Pi/network/staff acceptance.

Rollback prerequisites: preserve owner changes, record an approved known-good source revision/artifact identity, and review each exact path/import/config diff. There is no HEAD to roll back to today. Do not manufacture a baseline by committing unrelated user work without approval.

For a later authorized rollback, reverse only the reviewed mechanical change or return to its approved baseline and rebuild prior assets/images. Retain the same PostgreSQL engine/schema, Compose project, DB_VOLUME_NAME, credentials, certificate mounts and origin/ports. Pure moves should require no DB rollback/restore. If migration/data changes appear, stop and use the recovery runbook as a separately authorized operation. Broad git clean/reset, volume deletion and resetting development/company data are not restructuring rollback procedures.

No restructuring Phase 2 was started. A reviewed versioned baseline and automated preservation checks have higher immediate value than replacing this working application.

Final audit preservation check: the 88-file fingerprint above remains unchanged; only docs/repository-audit.md was added (89 untracked files total). Main remains unborn and the Git index remains empty. All source references in this document resolve. The audit-owned temporary PostgreSQL cluster and directory were removed.
