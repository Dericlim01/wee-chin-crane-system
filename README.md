# Wee Chin Fleet Office

Current environment/release instructions: [separated development, integration and immutable production](docs/environments.md). Historical business-phase checks/commands below remain dated evidence; use the current guarded test/startup paths.

Private company fleet-management app through Phase 6C; see [ROADMAP.md](ROADMAP.md). Vehicle records, documents/renewal history, persistent in-app expiry reminders, manual WhatsApp sharing, completed maintenance with exact parts used, office repairs, breakdown triage, jobs, worker/vehicle assignments, actual work sessions with explicit location updates, and read-only daily/worker reports with protected CSV export are implemented. Private deployment and recovery instructions are in [DEPLOYMENT.md](DEPLOYMENT.md) and [RECOVERY.md](RECOVERY.md); actual results are in [VERIFICATION.md](VERIFICATION.md). Native Pi verification and live deployment remain pending. There is no public registration or default account.

Initial reviewed baseline: `b847cab88fb04f52a9f706524ad0225b42c4e841` (107 files). The [baseline review](docs/git-baseline.md) retains the historical inventory and private-file exclusions. See [clean-checkout and CI verification](docs/environments.md#clean-checkout-and-github-actions) for current commands; the first hosted CI run remains pending.

## Current structure and command index

One private npm package and lockfile serve this application; no workspace or shared-core package is installed.

~~~text
frontend/          React screens, browser API/CSRF transport, Vite configuration
backend/src/       Express auth/admin and feature modules, PostgreSQL SQL, CLIs
migrations/        Eleven immutable versioned PostgreSQL migrations
scripts/           Node development, guarded tests, production checks, recovery
deploy/           Dockerfile, Nginx, separate environment definitions
tests/            API/database regressions and focused operational guards
docs/             Audit/history, boundaries, modularity/platform assessment, environments
.github/workflows/ Pull-request and main/int/prod verification; no publication/deployment
compose.yaml       Root deployment definition; production override stays under deploy/
~~~

Built output remains dist/client and dist/server. Browser → private HTTPS Nginx/static frontend → same-origin /api → Express → PostgreSQL 17. The API owns authorization, transactions/audits, reminder evaluation and session cleanup. Feature modules remain local: vehicles, documents, reminders, maintenance, repairs, breakdowns, jobs/workers, actual work/location and reports; there are no quotation or standalone customer modules. No uploads or desktop/offline runtime exists.

| Purpose | Repository command | Preconditions / authority |
| --- | --- | --- |
| Development | npm run migrate; npm run admin:create (initial only); npm run dev | Private development env/database; [environment setup](docs/environments.md#development-commands) |
| Automated verification + types/build | npm run test:integration -- --disposable | Generates its own attested Docker database; never targets development |
| Current production/restore rehearsal | npm run verify:production | Generates two disposable Docker environments; loopback port 9443 free |
| Optional desktop/phone browser checks | npm run verify:production -- --browser | Existing Chromium executable, separate temporary browser profile; no install |
| Focused non-database guards | npm run test:environment-tools; npm run test:recovery; npm run test:release-tools | No database reset; no lint command exists; CI runs these guards |
| Type/production compilation | npm run build | Also executed inside isolated integration/image builds |
| GitHub Actions | .github/workflows/verify.yml | PRs and pushes to main/int/prod; Node 24 + isolated Docker integration, no company secrets |
| Private startup/recovery/release | See [environments](docs/environments.md), [deployment](DEPLOYMENT.md), [recovery](RECOVERY.md) | Provisioned immutable release/storage/secrets; operator authorization required |

On this Windows workstation substitute node D:\nodejs\node_modules\npm\bin\npm-cli.js for npm. Bare npm test is an internal cluster-attested entrypoint. Historical phase commands below are records, not current setup instructions. [Shared candidates/platform constraints](docs/shared-core-candidates.md) remain an assessment, with no unpublished dependency adoption. [Human acceptance](ACCEPTANCE.md) is pending separately from automation.

## Requirements and defaults

- Node.js 24, npm, PostgreSQL 17, or Docker Engine with Compose v2. Current API/web images built for Linux ARM64 and their Node/Nginx probes ran under existing emulation in Phase 7A. Full ARM64-stack and native Raspberry Pi verification remain required; x86 Docker/restore results are separate.
- Single React/Vite frontend, Express/TypeScript API and PostgreSQL database. Nginx serves the built frontend and proxies `/api` over one HTTPS origin.
- Login is required initially. Roles: admin, supervisor, clerk, worker, guest. Admin permissions are fixed and reserved to authenticated admins. Other roles have configurable ordinary permissions. Guest vehicle creation/editing and document creation/correction/renewal are enabled by migration defaults, subject to the existing login-required setting.
- Phase 2 vehicle defaults and permission migration are documented below. Other Phase 1 permissions and security settings are preserved.
- Account removal means disabling, preserving audit history. Admins can reset passwords. Username changes, self-service password changes and password recovery are not part of Phase 1. Passwords: 12+ characters, at most 72 UTF-8 bytes (bcrypt limit).
- Browser sessions expire eight hours after their most recent use. Disable, role change or password reset increments an account version, invalidating all its existing sessions. Role permissions and login policy are read from the database on subsequent requests. Admin safety checks are serialized transactionally.
- Business timezone is Asia/Kuala_Lumpur. Document issue/expiry dates use PostgreSQL DATE and YYYY-MM-DD API strings without timestamp conversion.

## Local development (HTTP only)

```powershell
npm ci
# New setup only: never overwrite an existing .env.
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Edit `.env`: replace the password placeholders (use a URL-safe random value), set a random SESSION_SECRET using the generated value, and set DATABASE_URL to your development database. Never commit `.env` or credentials. Default development origin is `http://localhost:5173`; use that exact address, not its IP alias. Secure cookies are disabled only outside production.

Optional local database via Docker:

```powershell
docker compose --env-file .env -p fleet-development -f deploy/compose.development.yaml up -d --wait
npm run migrate
npm run admin:create
npm run dev
```

Alternatively create an empty `fleet` database in your installed PostgreSQL and set DATABASE_URL, then run the last three commands. `admin:create` prompts for username, display name and a hidden, confirmed password. It only works when there is no active admin. It has no password argument/env option and no HTTP registration route. Use the admin screen for subsequent accounts; securely deliver initial passwords individually.

Open [the local app](http://localhost:5173). The API listens on port 3000; Vite proxies `/api`. Keep local development ports firewalled and use development data. `npm run build` type-checks and builds both parts; `npm start` starts the built API only (use Vite during development, or Nginx for the production frontend).

### This workstation

The discovered npm launcher is broken; its working equivalent is:

```powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Legacy workstation setup (retain only if already configured; new development uses the separated configuration above): the prior verification run used an isolated, ignored `.local/pgdata` database cluster on localhost:55432, not the installed PostgreSQL service. The ignored `.env` points to `fleet_dev` in that cluster, with a random session secret. No admin account was pre-created there. To resume that local cluster if stopped:

```powershell
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run admin:create
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

This throwaway cluster uses local trust authentication for verification. It is **not a deployment configuration**; stop it when finished with `& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata stop` and use password-authenticated PostgreSQL for company data.

## Migrations and tests

Versioned PostgreSQL SQL remains in migrations/. Applied SQL must never be edited. The transactional advisory-locked runner now refuses a database ledger containing migrations absent from the selected image, preventing an incompatible rollback from starting. No new SQL migration is added by environment preparation.

Use the generated isolated Docker test environment; it never reuses development/company targets:

```powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:environment-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
```

The runner builds/tests with an attested disposable PostgreSQL cluster and no host ports. Bare npm test is an internal attested entrypoint; historical _test-only URLs below no longer authorize destructive tests. Current exact environment commands/storage mapping are in [docs/environments.md](docs/environments.md). Preserve existing .env/data; new development defaults intentionally use a separate database/volume.

## Docker / private HTTPS preparation

Production uses preloaded immutable API/web/PostgreSQL 17 images and an existing external database volume. Complete environment/release/rollback commands and required decisions are in [docs/environments.md](docs/environments.md). No live DNS/router/VPN/firewall/certificate account or company deployment is configured.

After a reviewed release exists, load its verified bundle, preserve/provision private .env.deploy and trusted certificate files, and retain the same project and DB_VOLUME_NAME. The template's portable COMPOSE_FILE selects root compose.yaml plus deploy/compose.production.yaml. Do not build source during production startup or merge development/test files.

```sh
node --env-file=.env.deploy scripts/production-check.mjs --images-only
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 120 db
node --env-file=.env.deploy scripts/production-check.mjs
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180
```

Only Nginx publishes the explicit private HTTPS address; it serves production frontend assets and same-origin /api. API/web stay unprivileged/read-only with dropped capabilities; readiness and migration failure gates remain. Full preflight and migration startup reject a database schema ahead of the selected image. Upgrades require verified backup, migration compatibility review and controlled write downtime; never delete volumes or automatically run down migrations. Native Pi/network/phone/human acceptance remain pending. A reviewed baseline commit now exists; selecting a release still requires candidate verification, native Pi and company acceptance gates.

## Security and operational limits

- Backend checks named permissions on every protected route. `/api/session`, `/api/login`, `/api/health` are intentionally public. Session info only exposes the visitor's own role and permission names. Unknown future endpoints return 404.
- Mutations require a session-bound random CSRF token and the configured exact Origin, including login, logout and guest mutations. Login regenerates the session/token; logout destroys the server-side session. HttpOnly, SameSite=Lax cookies are Secure in production. Avoid embedding the app in third-party pages.
- bcryptjs cost 12; parameterized queries and strict input validation; Helmet; bounded JSON requests; no request-body/session-token logging. Initial admin password stays out of argv/env. Audit details omit passwords/hashes and include before/after for changes. Guest events use actor_type=guest and no individual ID. Vehicle changes use this same guest attribution pattern.
- Login limits use database-backed, HMAC-keyed per-account and per-IP counters (10 attempts per 15 minutes, including successful attempts). Safe generic credential failures; shared office IPs can exhaust the budget. Adjust only with deliberate security review. No distributed cache is required.
- Audit API shows the latest 200 records; database keeps all. Audit retention/export and tamper-evident external storage are not implemented. A database operator can change records. The runtime connection currently owns the schema; separate migration/runtime DB roles can be introduced before live rollout if needed.
- Secrets live in `.env` with restricted host access; Compose environment variables are visible to Docker administrators. Rotate session secret to invalidate all sessions. Sessions and expired rate-limit entries are cleaned every 15 minutes while the API runs. The expiry evaluator runs at startup and every minute while the backend is running; see Phase 4A below.
- Security policy is enforced on the subsequent request; an already-running request may finish during a simultaneous policy change. Keep all access private via LAN/VPN; guest mode intentionally gives every reachable unauthenticated visitor the same permissions.

## Persistence, backup and restore preparation

The configured DB_VOLUME_NAME persists across container replacement. Use endurance storage, power protection and encrypted off-device backups. Logs rotate at 10 MB × 3 per service. Do not disable PostgreSQL durability. RECOVERY.md covers protected configurable paths, scheduling/failure monitoring, recovery dependencies and microSD-to-SSD migration while retaining original storage.

The tooling streams binary archives safely on Windows and Linux, validates readability/checksums and retains only recognized tool-created backups. Default mode uses the running Compose PostgreSQL tools; local installed PostgreSQL mode is documented in RECOVERY.md. Restore always creates a new explicitly named database, refuses existing names and clears restored sessions.

```sh
node --env-file=.env.deploy scripts/backup.mjs
node --env-file=.env.deploy scripts/restore.mjs /protected/backups/<EXACT_BACKUP>.dump fleet_restore_rehearsal_20261008
```

Copy dump and manifest to protected off-device storage. Keep secrets, certificates, recovery keys and configuration separately encrypted. Agree retention/recovery targets before live use. See RECOVERY.md for checks before switching recovered databases; no destructive overwrite command is provided.

## Phase 2 — Vehicle register

The Vehicles screen provides search, filters, sorting, pagination, details, add/edit, archive/restore and permission-controlled change history. Cranes, trucks, pickups (including Hilux), forklifts and other equipment share one register. There are no later-phase placeholder screens. Operational status is **not** document or legal compliance.

Required: unique company asset code (1–64 characters), type, brand/model (1–100 each) and operational status. Registration is optional (up to 32 characters); blanks become null. Crane capacity is optional, positive when supplied, up to 1,000,000 tonnes; leave it blank when unknown. Capacity is only applicable to cranes. Notes are optional (up to 4,000 characters). Inputs are trimmed by both API and a database normalization trigger. Database indexes enforce case-insensitive asset-code/registration uniqueness, including archived records. Internal spaces in identifiers are preserved, so `ABC123` and `ABC 123` are distinct. No guessed registration or capacity is generated.

Archival is separate from available / working / under repair / out of service. Archived vehicles are excluded by default, remain retrievable with view permission, retain identifiers, and must be restored before editing. No hard-delete endpoint is provided. Restoring preserves operational status. Creation/update/archive timestamps and authenticated actor UUID references are stored; guest actor references are null.

| Role | View | Create | Edit | Archive | Restore | History |
| --- | --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes | Yes |
| Clerk / supervisor | Yes | Yes | Yes | No | No | Yes |
| Worker | Yes | No | No | No | No | No |
| Guest | Yes | Yes | Yes | No | No | No |

Names: `vehicles.read`, `vehicles.create`, `vehicles.edit`, `vehicles.archive`, `vehicles.restore`, `vehicles.history`. Existing admin role controls can configure all six for ordinary roles and guests; admin grants remain fixed. Every vehicle operation also requires `app.access`. History requires both view and history. Admin controls still require an authenticated admin; disabling login never disables admin sign-in. When login is required, guests cannot access these endpoints. When it is disabled, everyone able to reach the private app can use the guest grants, including creation/editing by default.

Migration `002_vehicles.sql` creates the vehicle table/indexes/normalization trigger and adds the split permissions. Existing `vehicles.write` grants become create+edit, then the obsolete permission is removed. The requested create/edit defaults are added to clerk, supervisor and guest; history to clerk/supervisor; all vehicle grants to admin. Existing view grants/revocations, account data, sessions, login policy and unrelated permissions are preserved. Review guest access before applying to company data. This one-time defaults change is versioned in the migration; subsequent role configuration is preserved on reruns.

### API and concurrency

- `GET /api/vehicles`: query `search`, `type`, `status`, `archived=active|archived|all`, `sort=assetCode|registrationNumber|type|brand|model|operationalStatus|updatedAt`, `direction=asc|desc`, `page`, `pageSize`. Defaults: active only, asset code ascending, page 1, size 20. Maximum page size 100, maximum page 100,000; unknown query keys/sort options are rejected. Search is a case-insensitive literal substring across asset code, registration, brand and model; wildcard characters are escaped. Stable UUID tie-breaking and one-statement snapshots keep page totals/items consistent.
- `GET /api/vehicles/:id`: full record, including version and archive metadata.
- `POST /api/vehicles`: create with assetCode, type, brand, model and operationalStatus. Optional registrationNumber (string/null), capacityTonnes (number/null) and notes default to null, null and an empty string when omitted. Blank registration also becomes null. A missing registration is displayed as “Registration not recorded,” without assuming the equipment is unregistered.
- `PUT /api/vehicles/:id`: same full business fields plus the last loaded integer version. This replaces the business fields; omitted optional fields return to their defaults. Send their current values to preserve them.
- `POST /api/vehicles/:id/archive` and `/restore`: body `{version: <last loaded version>}`.
- `GET /api/vehicles/:id/history?page=1&pageSize=20`: vehicle-only audit events, maximum size 100. No account/security events are exposed through this endpoint.

Cookie mutations use the Phase 1 CSRF token and exact Origin checks. Requests re-check live identity, permissions and login policy. Mutations lock the vehicle row and reject stale versions with HTTP 409. Successful changes increment version; a no-op edit neither increments version nor emits an event. Identifier collisions return 409 with safe field errors; validation returns 400, forbidden actions 403, missing authentication 401 and missing records 404. Forms preserve entered values after failures. The conflict reload button explicitly discards unsaved values and fetches the current record; retrying an old version never overwrites another user's work.

Create/edit/status-change/archive/restore events contain field-level before/after values and record version. Status changes produce a status event alongside the edit event. Vehicle changes and all associated audit events commit atomically. Guest events say guest with no individual ID. History defaults exclude workers/guests, and show only the relevant vehicle's changes. Audit rows are retained in the existing audit_log table; no separate document data is stored on vehicles.

### Phase 2 upgrade and workstation commands

Back up first for company data. Do not reinitialize an existing database or rerun initial-admin creation when an active admin already exists. With the repository as the current directory:

```powershell
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
$npmCli = 'D:\nodejs\node_modules\npm\bin\npm-cli.js'
node $npmCli run migrate
# First-time setup only, if there is no active admin:
node $npmCli run admin:create
node $npmCli run dev
```

Open http://localhost:5173 using that exact hostname. The above cluster remains a local development/test fixture, not a deployment database. Phase 2 browser verification uses a separate generated disposable database and never overwrites .env or resets the development database. Docker build/start commands remain as documented above; Docker runtime and ARM64 execution are unverified until actually rehearsed.

Tests run files serially because both suites use the same explicitly disposable TEST_DATABASE_URL. The test role needs CREATE DATABASE permission for the isolated upgrade-preservation test; this creates/drops only a generated temporary database. Never use company data for TEST_DATABASE_URL. The upgrade test starts from migration 001 with a user/session/customized policy and checks that migration 002 and a rerun preserve those values. Vehicle tests also cover direct API denials, guest mode, database constraints, pagination, concurrent edit/archive/restore races, audit accuracy and injected audit failures that roll back mutations.

The historical Phase 2 suite contains 22 tests (10 foundation/security and 12 vehicle tests). Phase 3 adds 11 tests, for 33 total. See VERIFICATION.md for executed results, browser evidence and unavailable checks. Verification leaves development data and `.env` intact; its browser fixtures live in a separate generated database that is removed after checking guest audit attribution.

## Phase 3 — Documents and renewal history

Vehicle details now include PMA, PUSPAKOM and road tax. The Documents screen provides an office overview with literal substring search across asset code, registration, brand, model and document number; document-type/date-status/archive filters; and pagination. Missing required documents appear even when no term exists. Archived vehicles are excluded by default but authorized viewers can include them. Vehicle operating status is independent of document dates. Date indicators do not establish legal compliance or authorization to operate.

Migration `003_documents.sql` adds an extensible `document_types` catalogue, per-vehicle applicability settings and separate document terms. Cranes initially require all three types. Other equipment starts with **Applicability not configured** (NULL), so authorized staff must explicitly choose Required or Not applicable rather than assume the equipment's requirements. This extra state is visible in the overview and is never treated as valid. Changing a vehicle's type later preserves its explicit applicability settings; review them after reclassification. New catalogue entries can be added by a future migration; there is no type-administration UI.

Each term has optional document number (100 characters) and issue date, required expiry date, optional notes (4,000 characters), version, timestamps and authenticated actor references. Blank document numbers become null. Dates must be real Gregorian calendar dates in years 0001–9999, supplied as YYYY-MM-DD; issue cannot follow expiry. Database constraints also enforce ordering, and a partial unique index enforces one current term per vehicle/type. Guest actor references are null and audit attribution says guest, without identifying an individual.

Add creates the first term. Correct changes only the current term and audits before/after business fields. Renew requires a strictly later expiry, makes the old term historical and creates a linked successor in one transaction with its audit event. Historical terms are read-only through the API and UI. No term-delete endpoint exists. Changing applicability preserves all terms; Not applicable hides mutation controls until set back to Required. Archived vehicles allow viewing/history but reject all document/applicability mutations until restored.

All mutations lock the linked vehicle, coordinating with archive/restore, and check the loaded applicability version. Corrections and renewals additionally require the loaded **term ID and version**: a new renewal starts at version 1, so checking version alone would allow a stale form to modify a successor. Conflicts return HTTP 409 and preserve entered form values; the reload button explicitly discards them. Date validation errors return 400 with field errors where applicable. Safe permission/authentication/not-found responses reuse Phase 1 controls; CSRF token and exact Origin checks also apply to guests. Document data and audit events always commit or roll back together.

| Role | Read current | Create | Correct | Renew | History | Applicability |
| --- | --- | --- | --- | --- | --- | --- |
| Admin / clerk / supervisor | Yes | Yes | Yes | Yes | Yes | Yes |
| Worker | Yes | No | No | No | No | No |
| Guest | Yes | Yes | Yes | Yes | No | No |

Permissions are `documents.read`, `documents.create`, `documents.edit`, `documents.renew`, `documents.history`, `documents.applicability`. **Every** document operation additionally requires `app.access`, `vehicles.read`, and `documents.read`; a write grant alone does not permit access to a linked vehicle. Existing role controls configure ordinary role/guest grants; admins retain all grants. Existing login-required policy is unchanged. Migration 003 maps obsolete `documents.write` grants to create/edit/renew, removes that placeholder, and applies the table defaults once. Accounts, sessions, vehicles, policy and unrelated permissions are preserved; later grant changes survive migration reruns. Review guest grants before company use.

Status is calculated afresh on each API request from the current Asia/Kuala_Lumpur business date, never persisted: Not applicable; Applicability not configured; Missing (required without a current term); Expired (before today); Expires today; Due within 7 days (1–7); Due within 14 days (8–14); Valid (more than 14). Expiry remains valid through its stated calendar day. Refresh document screens to recalculate indicators after midnight. Phase 4A adds a backend reminder evaluator and a periodically refreshed notification inbox below.

### Document API

- `GET /api/document-types`: seeded catalogue codes and names.
- `GET /api/documents`: `search`, `typeCode`, `status`, `archived=active|archived|all`, `page`, `pageSize`. Defaults active, page 1, size 20; size capped at 100 and page at 100,000. Stable asset-code/vehicle/type ordering; one SQL snapshot for totals and items. Status values: `not_configured`, `not_applicable`, `missing`, `expired`, `expires_today`, `due_7`, `due_14`, `valid`. Includes the calculation's `today` as YYYY-MM-DD.
- `GET /api/vehicles/:vehicleId/documents`: current terms, applicability/settingsVersion, status and business date.
- `PUT /api/vehicles/:vehicleId/documents/:typeCode/applicability`: `{applicability: "required" | "not_applicable", version: <settingsVersion>}`.
- `POST /api/vehicles/:vehicleId/documents/:typeCode`: `{documentNumber, issueDate, expiryDate, notes, settingsVersion}` for the first term; optional number/date accept null and notes defaults to empty.
- `POST .../:typeCode/correct` and `POST .../:typeCode/renew`: same full term fields plus `termId` and `version` from the loaded current term. Send existing optional fields when preserving them.
- `GET .../:typeCode/history?page=1&pageSize=20`: current and historical terms, latest first, maximum size 100; requires history permission. Exposes only this vehicle/type's terms, never unrelated security/account audit events. Correction details remain in the admin audit log.

### Phase 3 upgrade on this Windows workstation

Back up company data first. Keep the existing `.env`; do not reset the database or recreate an existing administrator. Run from `D:\GitHub\company-system\wee-chin-crane-system`:

```powershell
# Start only if the documented local development cluster is stopped:
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
$npmCli = 'D:\nodejs\node_modules\npm\bin\npm-cli.js'
node $npmCli run migrate
# First setup only, if no active administrator exists:
# node $npmCli run admin:create
node $npmCli run dev
```

Open http://localhost:5173. Migrations run incrementally and preserve existing records. Docker startup remains documented above, with no runtime/ARM64 claim. Backup dumps include document types, applicability, all terms and audit records; include these in a future separate-database restoration rehearsal.

For the existing disposable local test database only:

```powershell
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/fleet_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
Remove-Item Env:TEST_DATABASE_URL
```

All three test files run serially and reset only the explicitly disposable test database. The test role needs CREATE DATABASE for generated migration-preservation databases. Phase 3 tests cover real DATE constraints, Malaysian midnight/leap years/thresholds, permissions and guest rules, direct API denials, archived vehicles, current-term uniqueness, history, concurrent first-add/correct/renew/applicability operations, accurate audit fields/linked IDs, rollback injection, overview filters and pagination, and preservation of populated Phase 2 data during migration/reruns.

## Phase 4A — Persistent expiry reminders and manual sharing

Migration `004_reminders.sql` adds expiry reminders, per-account read records and `document_terms.expiry_revision`. It preserves accounts, sessions, vehicle/document data, policy and existing grants. New permissions `reminders.read` and `reminders.acknowledge` default to admin, clerk and supervisor only. Existing role controls can configure them for other roles; admin grants remain fixed. Every reminder list/count/share/read action also requires `app.access`, `vehicles.read` and `documents.read`, with the existing login-required policy. Counts never bypass these checks. Permissions currently apply globally to vehicles/documents; there is no separate per-vehicle access model.

The backend evaluates reminders at startup and every **60 seconds**, independent of browser activity. It uses the current Asia/Kuala_Lumpur business date. Current Required terms on active vehicles qualify for one currently relevant milestone:

| Days remaining | Reminder |
| --- | --- |
| 8–14 | 14-day |
| 1–7 | 7-day |
| 0 | Expires today |
| Below 0 | Expired |

In normal daily operation new milestones first appear at 14 and 7 days, on expiry day and on the first overdue day. Expiry is valid through its stated date. No reminder is generated for missing terms, Not applicable/unconfigured settings, archived vehicles or superseded terms. Missing required documents remain in the Documents overview.

**The server cannot generate reminders while it is off.** On resuming, it creates only the current milestone, with no backlog of missed milestones. Once generated, reminders and read state survive restarts. A unique `(term_id, expiry_revision, kind)` constraint prevents duplicates; a PostgreSQL transaction advisory lock coordinates concurrent backend instances. The evaluator locks vehicle rows before reading their document state, matching mutation lock order. No Redis, extra service or external message delivery is used. Failures log a generic error and retry on the next tick; overlapping evaluations within one process are skipped. Repeated evaluations avoid rewriting unchanged reminder rows within the same business date.

The inbox shows **only the currently relevant active milestone for each eligible term**. Prior milestones are retained in the database as inactive records, without an inbox history screen. Thus unread counts do not accumulate old 14-day/7-day milestones once the current milestone changes. Days remaining, document number, asset code and registration are joined from current data rather than copied stale text.

Renewal, expiry-date correction, applicability changes and archive/restore synchronously invalidate reminders through database triggers inside the existing audited mutation transaction. Correcting expiry increments a separate expiry revision, including when changing back to a previously used date. Correcting only notes/number/issue date preserves the revision and existing read state. Inbox/count/share/read queries additionally verify current term, revision, Required applicability, active vehicle and current milestone on every request, so outdated records are hidden immediately even before the next evaluator tick. Restore or Required applicability is reevaluated within the next minute; the existing deduplicated reminder/read state is reused when its revision and milestone remain unchanged. No document issue is dismissed by reading its reminder.

The Notifications navigation badge is the signed-in account's unread count. Inbox filters are All/Unread and reminder type, with 20 rows per UI page. Inbox and badge refresh every minute while in use; Refresh reminders requests current data without triggering generation. Mark read and Mark all active reminders read affect only the authenticated account, require `reminders.acknowledge`, CSRF and exact Origin, and audit atomically. Mark-all applies to **all active authorized reminders**, irrespective of current UI filters/page. Reading is idempotent. If guests are granted reminder viewing, they can view/share but have no persistent personal read state or unread badge; acknowledgement still requires an authenticated account even if the permission is granted to guests.

### Manual WhatsApp sharing

An explicit Share via WhatsApp button fetches a freshly authorized message preview with asset code, optional registration, document type, expiry date and current days remaining/overdue. A second link opens a URL-encoded `https://wa.me/?text=...` message. **The user chooses the recipient and must send the message in WhatsApp. Opening the link does not mean it was sent.** Review the prepared text before sending, particularly if another person changes the document after preparation. The app does not collect WhatsApp credentials, specify a recipient, send server-side messages, automate WhatsApp Web or record a delivery claim. External link opening/sending is deliberately outside the verification performed here.

### Reminder API

- `GET /api/reminders?read=all|unread&kind=due_14|due_7|expires_today|expired&page=1&pageSize=20`: defaults All/all kinds; stable expiry/asset/ID ordering. Maximum size 100 and page 100,000; unknown query keys are rejected. Returns current data, `today`, `personal`, per-account `readAt` (null for guest), totals and page metadata. Guest unread filtering returns 400 because no personal state exists.
- `GET /api/reminders/count`: authorized active `total`, per-account `unread`, and `personal`; guests receive unread=0, personal=false. No filters accepted.
- `GET /api/reminders/:id/share`: current authorized preview `{message,url}`; invalidated/inactive reminders return 404. No external request or delivery occurs on the server.
- `POST /api/reminders/:id/read` and `POST /api/reminders/read-all`: body `{}`; use the session CSRF token and configured Origin. Account identity comes from the session, never a supplied user ID. Guest acknowledgement returns 401; missing grants return 403. Stale/inactive individual IDs return 404. Read actions do not change document terms or their eligibility.

### Windows upgrade/startup and verification

Keep the existing `.env` and database. Back up company data before upgrades. From the repository:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
# Only if the isolated local development cluster is stopped:
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
$npmCli = 'D:\nodejs\node_modules\npm\bin\npm-cli.js'
node $npmCli run migrate
node $npmCli run dev
```

Open http://localhost:5173. Do not recreate an existing admin; for first setup only use `node $npmCli run admin:create`. No extra reminder worker command is required. `npm start` also starts the evaluator in the built API. Migration startup in Docker remains prepared as above, with runtime/ARM64 verification deferred to Phase 4B.

```powershell
# Destructive fixtures: use only this explicitly disposable local test database.
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/fleet_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
Remove-Item Env:TEST_DATABASE_URL
```

There are now four serial test files and **45 tests**: 33 existing plus 12 reminder tests. Tests inject a clock for thresholds/Malaysia midnight/catch-up and use real PostgreSQL for startup/periodic scheduling, restart/concurrent deduplication, immediate invalidation, correction revisions, restore, concurrent mutation locks, filtered permissions/counts/sharing, independent reads, CSRF, audit rollback and migration preservation. See VERIFICATION.md for actual results and browser evidence.

Reminders and per-account reads are included in normal PostgreSQL backups; no separate attachment storage is needed. Inactive reminder/audit retention and backup recovery targets should be decided before company use. Phase 4B must rehearse restoration and verify Docker/ARM64, private HTTPS/network restrictions and storage reliability. These remain unverified in Phase 4A; nothing has been deployed or pushed.

## Phase 4B — Preparation and recovery verification

The preceding Phase 4A deployment limitations are historical. Linux x86-64 Docker image builds, private HTTPS container runtime, migration failure gating, persistence and full logical-backup restoration have now been exercised in an isolated project. All 45 application/security tests and three new recovery guard tests pass; type checks and production builds pass. ARM64 base-image variants are confirmed, but this engine's ARM64 build attempt failed with `exec format error`; ARM64 execution and native Pi checks remain pending. See VERIFICATION.md for the exact boundary.

Run the existing application checks on this Windows workstation:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
# Start the documented local cluster only if it is stopped:
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/fleet_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
Remove-Item Env:TEST_DATABASE_URL
```

Tests erase only the explicitly disposable `_test` database. Exact repeatable Docker/certificate/recovery rehearsal commands and eventual Pi startup commands are in DEPLOYMENT.md; backup/local restore/scheduling/incident/SSD commands are in RECOVERY.md. No new schema migration or business feature is introduced in Phase 4B. Keep development startup/migration commands above unchanged. Before live deployment, confirm Pi OS/architecture, real hostname/LAN address, VPN and certificate approach, off-device backup destination and recovery targets. No deployment, push or Phase 5 work is included.

## Phase 5A — Completed maintenance and exact parts

Migration `005_maintenance.sql` adds `maintenance_records`, ordered `maintenance_parts` and five named permissions. Apply it with the existing migration runner; it preserves accounts, sessions, vehicles, document renewals, reminders/read state, audit events, security policy and existing customized grants. Repeated runs preserve maintenance permission customization. Back up before applying migrations to company data. This verification did not migrate the development database.

The Maintenance screen is a paginated office register, and every vehicle detail has its own maintenance section when authorized. Add completed service, repair, inspection or other work; correct the record and its entire parts list together; review details/change history; void incorrect entries with a required reason. Voided entries retain their parts/history and are read-only, excluded by default and discoverable using the visibility filter. No hard-delete or restore-void route exists. Archived vehicles remain readable but must be restored before any maintenance mutation. Recording work never changes operational status or document compliance.

Maintenance dates are strict `YYYY-MM-DD` PostgreSQL DATE values, displayed as Malaysian calendar dates. The server supplies Malaysian today and rejects future work; the database independently enforces the same future-date rule. Browser date inputs may use the browser's local date display convention. Readings are optional, nonnegative kilometres/operating hours; historical readings need not increase. Quantity must be positive and units are entered explicitly (for example piece or litre). No capacity, intervals or readings are inferred.

Required summary: 1–2,000 characters. Optional workshop: 200; notes: 4,000. Up to 30 parts per record: required name (200), optional brand (100), model/part number (200), notes (1,000), required unit (50). Readings/quantities are bounded to 1,000,000,000,000. All text is trimmed; blank optional workshop/brand/part-number values become null, while notes remain empty strings. Empty readings become null. The existing 16 KB JSON request limit also applies, so extremely long combined entries may need shorter text. Zero-part inspections and repeated part numbers are supported. Descriptions are stored on each historical line, without a parts catalogue or inventory.

| Role | View | Create | Edit | Void | Change history |
| --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes |
| Clerk / supervisor | Yes | Yes | Yes | No | Yes |
| Worker | Yes | No | No | No | No |
| Guest | Yes | Yes | Yes | No | No |

Admins configure ordinary role permissions in the existing Permissions screen. Every endpoint additionally requires `app.access`, `vehicles.read` and `maintenance.read`; guest access still requires login to be disabled. Part/history endpoints use the same backend controls. Guest audit events have no individual actor ID. Record, parts and audit changes commit atomically. Editing and voiding require the current version, return 409 on a stale version and preserve unsaved browser form values until an explicit reload. Voids require a 1–1,000 character reason. History exposes only `maintenance.*` events for that record, including previous/new values and exact part changes.

API:

- `GET /api/maintenance`: `search`, `vehicleId`, `category`, inclusive `from`/`to`, `voided=active|voided|all`, `page`, `pageSize` (default 20, maximum 100). Search matches asset/registration, summary, provider and part name/brand/model number; matching several parts never duplicates a record. Fixed date/creation/ID ordering is deterministic.
- `GET /api/maintenance/:id`, `/parts`, `/history` (history pagination uses the same bounded page parameters).
- `POST /api/vehicles/:vehicleId/maintenance`; `PUT /api/maintenance/:id` with version; `POST /api/maintenance/:id/void` with version and reason. Cookie mutations retain CSRF and exact-Origin requirements.

### Phase 5A migration and startup on this workstation

Keep the existing `.env`. Start its local PostgreSQL cluster only if stopped, then apply pending migrations and run development:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open `http://localhost:5173`. Use the existing admin; `run admin:create` is only needed if there is no active admin. The documented verification commands above now run 58 application tests plus 3 recovery guards and the production build. Tests must target disposable `_test` databases, never development/company data. Logical database backups automatically include maintenance and exact part rows; retain the matching application release and recovery dependencies. The deployment rehearsal comparator now includes these tables and discovers the migration count, but Docker/restore rehearsal was not rerun in Phase 5A. Historical x86 Docker verification and the ARM64 build failure remain unchanged. Phase 5B proposes open repair tracking and breakdown reporting; uploads, inventory, purchasing, scheduling and jobs remain deferred.

## Phase 5B — Office repairs and operational status

Migration `006_repairs.sql` adds vehicle-linked `repair_cases`, append-only `repair_progress`, maintenance references in `repair_maintenance` and seven configurable permissions. Existing data, security settings and customized grants are preserved. Case references use a database sequence (`RP-00000001`); gaps are normal after rolled-back transactions. Multiple active faults can coexist on one vehicle.

The Repairs screen shows active cases by default, with search by reference/problem/workshop/asset/registration, state/type/vehicle filters and pagination. Vehicle details also show repairs. Office actions are: report, correct active details, start work, append progress, link completed maintenance, complete with a resolution, or cancel with a reason. Reported → in progress, reported → completed, and in progress → completed are allowed. Either active state can be cancelled. Completed/cancelled cases and their links/notes are read-only; reopening and hard deletion are absent. Existing archived vehicles retain readable repair history but disallow mutations.

Creation requires an explicit vehicle status choice of **under repair** or **out of service**, `vehicles.edit`, and the current vehicle version. Status, case and both audits commit together. Repair state and vehicle operational status are separate. Every mutation locks the vehicle before the case. While any reported/in-progress case exists, the generic vehicle editor/API rejects available/working and archival with the active case references. Under repair/out of service remain explicit permitted choices. Completing/cancelling leaves vehicle status unchanged; once all active cases close, an authorized office user can check the vehicle and explicitly choose any status in the existing vehicle editor. Operational status never establishes document compliance or legal authorization to operate.

Reported-at is an ISO timestamp with `Z` or an explicit offset, never a bare local timestamp; future values are rejected by API and database. The interface labels input and event display in Asia/Kuala_Lumpur. Reported time must precede or equal existing progress notes and start/close, and closure must not precede work start. Start/close times are server-generated. An optional expected completion is a PostgreSQL DATE, on/after the Malaysian reported date; it may be a missed past estimate, and is never a guarantee. Problem/resolution/cancellation/progress text is trimmed and bounded to 2,000 characters; optional workshop to 200. Blank workshop/expected date become null.

| Role | View | Create | Edit/link | Progress | Start/complete | Cancel | History |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Clerk / supervisor | Yes | Yes | Yes | Yes | Yes | No | Yes |
| Worker | Yes | No | No | No | No | No | No |
| Guest | Yes | Yes | Yes | Yes | Yes | No | No |

Names are `repairs.read`, `.create`, `.edit`, `.notes`, `.transition`, `.cancel`, `.history`. Existing role controls configure ordinary grants. All repair endpoints require `app.access`, `vehicles.read`, `repairs.read` and the relevant action permission. Guest access requires login to be disabled. Creation additionally requires `vehicles.edit`; linking and linked-record access require `maintenance.read`. History redacts maintenance link IDs when maintenance viewing is not authorized. Admin controls still require an authenticated admin. Guest progress/audits identify shared guest activity, never a person.

Maintenance links reference existing Phase 5A records/parts without copying or automatically creating work. At most 30 distinct same-vehicle records may be linked; the backend and database enforce vehicle matching. Voided records may remain linked and show their current void status when fetched. Voiding work never rewrites a closed repair; refresh/reopen the case view to see changed maintenance status. Corrections, links, notes and transitions require the current case version and increment it. Transactional audits include previous/new details, link IDs, appended notes and closure reasons. A stale request returns 409; entered form/link values remain until explicit reload. Progress notes have no edit/delete API and a database immutability trigger.

API:

- `GET /api/repairs`: `search`, `state=active|all|reported|in_progress|completed|cancelled`, `type`, `vehicleId`, `page`, `pageSize` (default 20, maximum 100). Fixed reported-time/ID ordering. Active case count and current vehicle status accompany each case.
- `GET /api/repairs/:id`, `/notes`, `/history`, `/maintenance`. Notes/history accept bounded pagination. Linked maintenance exposes only authorized maintenance summaries/dates/void state.
- `POST /api/vehicles/:vehicleId/repairs`: editable details plus explicit `vehicleStatus` and `vehicleVersion`.
- `PUT /api/repairs/:id`: editable details plus `version`.
- `POST /api/repairs/:id/start|complete|cancel|notes`: `version`, plus `resolutionSummary`, `reason` or `note` as applicable.
- `PUT /api/repairs/:id/maintenance`: `version`, `maintenanceIds`. All cookie mutations retain exact Origin and CSRF protection.

### Migration/startup and verification on this workstation

Preserve `.env`; back up company data before future migrations. Start the documented local cluster only if stopped:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open `http://localhost:5173`; keep the existing account or use `run admin:create` only if no active admin exists. To verify separately, use the explicitly disposable database; never set a development/company database as TEST_DATABASE_URL:

```powershell
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/fleet_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
Remove-Item Env:TEST_DATABASE_URL
```

The final Phase 5B verification passed 75 application tests (58 existing + 17 repair), 3 recovery guards, type checks and the production build. It uses a freshly created disposable suite database plus a separate browser database; it does not migrate development data. Logical backups include repair cases, notes, links and reference sequence automatically. The deployment comparator includes these new tables, but no new Docker/restore rehearsal was run. Historical Phase 4B x86 results and ARM64 exec-format failure remain unchanged; ARM64/native Pi gates are pending. Before live use, rehearse backup/restore with maintenance/repair fixtures. Phase 5C proposes worker breakdown reporting and office notifications. Jobs, uploads, inventory and repair costs are deferred.

## Phase 5C — Worker breakdowns and office notifications

Migration `007_breakdowns.sql` adds reports, append-only clarification notes, one persistent submission notification per report and per-account read rows. Readable references use `BD-00000001` (sequence gaps are normal). Earlier data, sessions, settings and customized grants are preserved. Apply with the existing migration runner; back up company data before migrations. Development data was not migrated during verification.

Workers select an active vehicle, describe the problem and enter required site/location text from a phone or desktop. Details, coordinates and an earlier occurred-at time are optional. Site text alone works; **Use my location** makes one browser location request only after a click, with denial/unavailability fallback. No continuous tracking is used. Occurred time defaults to server now; submitted time is server-controlled. API event timestamps require ISO `Z`/offset; display/input uses Asia/Kuala_Lumpur. Future occurrences and incomplete/invalid coordinate pairs are rejected. Summary is trimmed, 1–2,000 characters; site 1–300; details up to 4,000; coordinates latitude -90..90 and longitude -180..180. Shared guests may supply a 200-character optional self-reported name/contact, explicitly unverified.

Submitted content and reporter metadata cannot be edited or hard-deleted. Ownership comes from the authenticated session; own-view users cannot retrieve another report, notes or notifications by guessing IDs. Guest confirmation contains only the submitted report's ID/reference and replay flag; it is not a public access link. Keep the reference for office follow-up. Submit-only users have a bounded active-vehicle identity picker without requiring vehicle/document/maintenance editing or full vehicle access.

Each form generates a UUID submission key. The database enforces uniqueness within the submitting account or guest session (guest scope stored as a keyed hash, never a raw session token). Concurrent identical retries return the original reference without duplicating reports, audits or notifications; changed content under the same key returns 409. The key/values stay in the open form after recoverable errors. Cancelling/opening a fresh form starts a new key; navigating away/reloading does not preserve unsent drafts. Guest cookie/session loss or a session-secret rotation creates a new scope, so follow up with the known reference instead of submitting again.

Office users acknowledge, add append-only clarification, create a repair with an explicit under-repair/out-of-service choice, link an existing active same-vehicle repair, or dismiss an unlinked report with a required reason (up to 2,000 characters). Acknowledgement leaves review pending. Linking/dismissal resolves triage. Report content stays intact and linked reports display the current repair state even after closure. Clarification can be appended after triage, until the vehicle is archived; there is no note editing/deletion or triage reopening/unlinking in this phase.

Pending submitted/acknowledged reports block available/working and archival through generic vehicle API requests too. Vehicle registers/details show **Breakdown awaiting review** beside recorded operational status. Submission, acknowledgement, dismissal and repair closure never automatically change vehicle status. Repair creation reuses Phase 5B's shared transactional creation/status/audit helper and requires current vehicle/report versions. Repeated concurrent creation for the same report and same choices returns its one linked case; conflicting choices return 409. Other pending reports/active repairs keep their restrictions. All report mutations hold the vehicle first, then report/case rows; submission first takes a scoped retry lock and then the vehicle. Operational status never determines compliance or legal authorization.

| Role | Submit | Own reports | All reports | Office triage | History | Breakdown inbox |
| --- | --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes | Yes |
| Clerk / supervisor | Yes | No | Yes | Yes | Yes | Yes |
| Worker | Yes | Yes | No | No | No | No |
| Guest | Yes | No | No | No | No | No |

Named grants: `breakdowns.submit`, `.own`, `.all`, `.triage`, `.history`, `.notifications`. All require `app.access` and existing login/guest policy. Own viewing requires an account; all viewing is configurable. Triage/history/inbox additionally require access to the report. Repair creation requires `repairs.read`, `repairs.create`, `vehicles.read`, `vehicles.edit`; linking requires `repairs.read`, `repairs.edit`, `vehicles.read`, `vehicles.edit`. Account disabling/permission revocation and all existing sessions/Origin/CSRF safeguards remain effective.

The existing Notifications page now contains separately authorized **document expiry** and **breakdown submission** sections, with their combined authorized unread badge. Expiry eligibility/API/read-state behaviour is unchanged. Breakdown counts do not require document or maintenance permissions. A submission notification remains after acknowledgement, triage and repair closure, showing current state. Read rows follow the existing per-account pattern in a separate FK-safe table; reading/mark-all affects only that account, never report acknowledgement or another account. Guests have no personal read state. Inbox/badge refresh every minute or manually while using the app: **no background phone push or automatic WhatsApp delivery**. Authorized office users may prepare current vehicle/problem/site/time/reference text, choose a recipient in WhatsApp and send manually; nothing is sent by this server.

Reports/notifications/audits commit atomically; repair/status/link/triage/read changes also roll back with failed audits. Scoped history includes meaningful previous/new values without unrelated account/security events. The existing 16 KB request limit applies. Location/contact text is private company data: restrict permissions and secure backups accordingly.

API:

- `GET /api/breakdown-vehicles`: active identity picker, bounded search/page/pageSize, submit permission. `GET /api/breakdown-report-vehicles`: only vehicles from authorized report results for filtering without submit/full vehicle grants.
- `POST /api/breakdowns`: vehicleId, submissionKey, problemSummary, site and optional details/coordinates/occurredAt/selfReportedContact. Same-content retry 200, first acceptance 201.
- `GET /api/breakdowns`: search reference/problem/site/asset/registration; state `all|pending|submitted|acknowledged|linked|dismissed`, vehicleId, inclusive Malaysian submitted-date `from`/`to`, page/pageSize (default 20, maximum 100). Own-view filtering is enforced in SQL.
- `GET /api/breakdowns/:id`, `/notes`, `/history`; notes/history bounded pagination.
- `POST /api/breakdowns/:id/acknowledge|dismiss|notes|link|create-repair`: current report version; reason/note as needed; link also repairId/repairVersion; create also explicit vehicleStatus/vehicleVersion and optional workshop/expectedCompletion.
- `GET /api/breakdown-notifications`, `/count`; read=all|unread and bounded pagination. `POST /api/breakdown-notifications/:id/read` or `/read-all` with `{}`. `GET /api/breakdowns/:id/share` requires notification/all-report access and prepares a manual link only.

### Phase 5C migration/startup on this Windows workstation

Keep the existing `.env`; start its documented local cluster only if stopped:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open `http://localhost:5173`. Use the existing admin; `run admin:create` only if no active administrator exists. Run the existing documented test/recovery/build commands against a disposable `_test` database. Database backups include report content, notes, notifications/read state and the reference sequence; the rehearsal comparator includes new tables, but Docker/restore rehearsal was not rerun. Historical x86 Docker verification and ARM64 exec-format failure remain unchanged; ARM64/native Pi checks and new-release restore rehearsal remain pending. Phase 6A proposes office job creation and worker/vehicle assignments; uploads, automatic messaging, inventory and cost accounting remain deferred.


## Phase 6A — Office jobs and assignments

Migration 008 adds an account-independent worker directory, jobs, worker/vehicle identity snapshots and scheduled reservations. Apply with the existing migration runner; take a verified backup before migrating company data. Verification uses disposable databases and does not migrate development data. References use JB-00000001; sequence gaps are normal.

Worker profiles require a trimmed unique case-insensitive code (1–64 characters), display name (1–100), active state and optional unique existing-account link. No passwords/authentication fields are copied. Office staff can correct/deactivate profiles; there is no deletion. Linked accounts may have any company role. Disabled accounts cannot sign in. An inactive profile still permits its linked authenticated account to read historical assigned jobs; inactivity prevents new scheduling and flags existing bookings for review. Link changes affect ownership on subsequent requests, including historical jobs. No past identity snapshot is rewritten.

Jobs require a work title (1–2,000 characters) and site (1–300). Optional customer name (200), contact (500), office notes (4,000) and planned times may be incomplete in drafts. At most 30 workers and 30 vehicles may be assigned; duplicates are rejected. Each assignment stores only resource identity, preserving corrections/removals/replacements in audits. Retained assignments keep their original snapshot; removing and re-adding creates a new current snapshot. Drafts do not reserve resources. Schedule requires a complete ordered time window and at least one eligible worker and vehicle. Timestamps require ISO offsets and are stored as timestamptz, with editing/display in Asia/Kuala_Lumpur. Future planned jobs are allowed.

Scheduled reservations use half-open [start,end) intervals: adjacent jobs may share resources. All job/profile mutations take one transaction-scoped planning advisory lock, then sorted vehicle rows, sorted worker rows and finally the job. Reservation conflict checks/replacement, assignment snapshots, job versions and audits commit together. Existing fleet mutations hold their vehicle first and never request the planning lock. This simple serialized planning workflow suits this company's scale; direct SQL writes must not bypass it. Failed rescheduling leaves the original booking intact. Conflicts name the resource and show job reference/title/site only with all-job viewing permission; otherwise details are restricted.

Scheduling/rescheduling rejects inactive workers, archived vehicles, under-repair/out-of-service status, active repairs and pending breakdowns. Available/working are schedulable subject to those checks. Later fleet or profile changes do not cancel a booking: current eligibility produces Needs review in registers/details/agenda, and reservations remain until office rescheduling or cancellation. No start/finish or job completion is implemented. Scheduling/cancellation never change vehicle operational status. Cancelled jobs retain assignments/history, require a reason and remain read-only; their reservations are released.

Authorized office users with vehicles.read and documents.read receive current missing/unconfigured/expired/due warnings and projected expiry before the last instant of the job window. Calendar expiry dates remain valid through their calendar day. Missing/expired documents warn rather than automatically block scheduling; these indicators never establish compliance or legal authorization. Job endpoints do not expose document numbers, term IDs, renewal history or notes. Users without those document permissions receive no document-warning fields.

| Role | All jobs | Own assignments | Create/edit | Schedule/assign | Cancel | Job history | Worker profiles |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Admin | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Clerk / supervisor | Yes | No | Yes | Yes | No | Yes | Yes |
| Worker | No | Yes | No | No | No | No | No |
| Guest | Yes | No | Yes | Yes | No | No | No |

Named permissions: jobs.all, jobs.own, jobs.edit, jobs.schedule, jobs.cancel, jobs.history, workers.manage. Existing admin role controls configure ordinary grants; existing app.access/login-required/guest/CSRF/Origin/session rules apply. Assignment changes require scheduling permission in addition to job editing when performed through PUT. Scheduled time changes also require scheduling permission. The schedule endpoint only changes time/resources, preserving office detail fields. History additionally requires all-job access. Worker-account selection requires worker-management permission and returns only ID/display name/username/active state, never passwords, sessions or full account records. Resource selection requires scheduling permission and returns bounded planning identities/eligibility/conflict feedback, without documents or maintenance data.

Authenticated own access follows current worker-profile linkage, using SQL filtering for list totals and detail checks. Workers see scheduled/cancelled assigned jobs, not drafts, and only reference/title/site/times/state/assigned identities/current review issues. Customer information, office notes, actor metadata, cancellation reason, edit version, document warnings and job history are withheld by default. A guessed unowned ID returns 404. Accounts without a linked assigned profile see an empty My assignments register. Guest all-job access is deliberately shared office access under configured guest rules, not individual worker ownership.

The interface provides an office register, search/state/site/Malaysian date filters, bounded pagination, Today and Next 7 days list agendas, details/history, drafts, scheduling, cancellation, worker profiles and read-only My assignments. Agenda date filters include jobs intersecting the chosen calendar window; incomplete drafts are excluded when date filtering. Current booking warnings in the resource picker may include the job being edited; final scheduling ignores its own reservation. Form values remain after recoverable validation/conflict errors; Reload explicitly discards drafts. Navigation/reload does not persist unsaved forms. The existing 16 KB body limit applies. No notification types were added.

API:

- GET/POST /api/workers and PUT /api/workers/:id; list search/activity/page/pageSize and versioned corrections. GET /api/worker-accounts provides bounded searchable account choices.
- GET /api/job-resources?kind=worker|vehicle with search/page/pageSize and optional plannedStart/plannedEnd for conflict preview.
- GET/POST /api/jobs; list search/site/state/from/to/page/pageSize (default 20, maximum 100). POST creates a draft.
- GET/PUT /api/jobs/:id; PUT replaces editable detail/time/assignment fields with a current version.
- POST /api/jobs/:id/schedule requires version, complete plannedStart/plannedEnd, workerIds/vehicleIds. Supports initial scheduling and rescheduling/assignment changes.
- POST /api/jobs/:id/cancel requires version and reason. GET /api/jobs/:id/history is scoped to job events with bounded pagination.

### Phase 6A commands on this Windows workstation

Keep the existing .env. Start its documented local cluster only if stopped:

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open http://localhost:5173. Use existing accounts; run admin:create only if there is no active administrator. For tests, first create a separate empty database ending in _test; never use development/company data:

```powershell
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/fleet_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
Remove-Item Env:TEST_DATABASE_URL
```

Final results: 109 application tests (92 existing + 17 planning), 3 recovery guards, type checks and production build passed. Logical backups automatically include the new tables/reference sequence; the future rehearsal comparator includes them, but Docker/restore was not rerun. Historical x86 Docker/restore evidence and ARM64 exec-format failure remain unchanged. ARM64 execution, native Pi, real-phone GPS and a new-release restoration rehearsal remain pending. Proposed Phase 6B covers worker work updates, time and site/location; Phase 6C covers daily/worker reports. Actual work start/finish, payroll, recurrence, uploads and new notifications remain deferred.

The existing role editor accepts up to 100 named grants so the expanded permission set can be saved; unknown/reserved admin grants remain rejected.

Mutating an existing job also requires authorized job visibility. An own-assignment account given an additional action grant remains restricted to its currently linked assigned jobs; guessing another job ID returns 404. Ordinary workers remain read-only by default.

## Phase 6B — Actual work and explicit location

Migrations 009 and 010 add work sessions, immutable worker/vehicle identity and account ownership, append-only locations, scoped retry keys, metadata/versions/void reasons, seven configurable work permissions and stable location append order. Run the existing migration command; do not reset your database. Planned reservations and job site never change from actual work. Start/Finish now use server time; historical entry and correction use Malaysia datetime inputs with seconds. Unchanged correction inputs preserve original timestamp precision. Completed duration derives from actual timestamps; unfinished sessions have no completed duration. Across-midnight and back-to-back actual sessions are supported.

Workers start from My assignments and can finish/update location from My work even after their profile is relinked, deactivated, or later fleet issues arise. Ownership is captured at session creation; a newly linked account cannot take over the previous account's sessions. Disabled accounts still lose access through existing session security. Office users can finish with a reason, record completed historical work for currently assigned resources, correct completed records with a reason, and view scoped audits. Admins alone may void by default; voided work remains readable and read-only, excluded normally.

| Permission | Default roles |
| --- | --- |
| work.own.record / work.own.read | Admin, worker (authenticated own identity only) |
| work.all / work.office | Admin, clerk, supervisor, guest |
| work.correct / work.history | Admin, clerk, supervisor |
| work.void | Admin |

Guest operations require login to be disabled and app.access; they always remain guest activity, identify the selected worker, and cannot use own-work endpoints. Own responses omit office actor/account identifiers and never include customer contacts or office job notes. Selection endpoints expose resource labels only. Office register filters cover job/worker/vehicle, state and actual-start Malaysian date, with bounded pagination. Historical-job search returns at most 50 scheduled choices; refine the search. Change history loads scoped events in bounded pages with Earlier work changes. Location timelines remain available in session details.

New worker starts require a scheduled job, current active assignment and eligible vehicle; historical completed entries permit later inactive/repair conditions to record truthful past work, but require current assignments and a scheduled job/unarchived vehicle. Existing sessions can close or be corrected after cancellation/archival. Running sessions block cancellation and removal of their worker or vehicle assignment. Rescheduling retained assignments does not rewrite actual time. Actual time may exceed bookings; warnings request office review without extending reservations or changing vehicle status.

All planning/work mutations share the planning advisory lock, followed by vehicle/worker/job/session row locks. Overlap checks cover all non-voided actual work across jobs; a database unique index additionally protects one running session per worker. Start, finish and location retries use account/guest-session keys and stored results; reuse with different content conflicts. Retry authorization uses current permissions. Direct database administration must not bypass these workflows. Session/location/audit/key writes commit together. Location is explicit text, with optional device coordinates after clicking Use my location; denial is recoverable. Coordinates are user-provided, not verified attendance. No continuous tracking, payroll, daily reports, offline sync or notifications are added.

### Phase 6B commands on this Windows workstation

From D:\GitHub\company-system\wee-chin-crane-system, if the ignored local test cluster is stopped:

```powershell
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
# Only for the first administrator, if none exists:
node D:\nodejs\node_modules\npm\bin\npm-cli.js run admin:create
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open http://localhost:5173. Existing .env is preserved. For verification create a separate disposable *_test database first; tests truncate it:

```powershell
$env:TEST_DATABASE_URL='postgres://fleet_test@127.0.0.1:55432/YOUR_DISPOSABLE_test'
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
```

Local trust authentication is for disposable verification only. Company deployment still requires the private HTTPS, password-authenticated database and recovery preparation in DEPLOYMENT.md/RECOVERY.md. Physical-phone GPS and native Pi/ARM64 remain unverified; Docker/restore was not rerun for this release.

Phase 6B final review: **132 application tests and 3 recovery-tool tests passed**, with frontend/backend type checks and production build passing. Desktop and phone browser checks covered server-time start/finish, denied GPS with text-only fallback, historical midnight work, correction conflicts, voiding and scoped history. Successful mutations clear cached change history; use View work change history to load the latest events. Custom own-history grants still withhold account/actor identifiers and enforce captured session ownership. Detailed evidence and remaining deployment limitations are in VERIFICATION.md.

## Phase 6C — Daily working and worker reports

Migration `011_reports.sql` adds four configurable permissions and indexes for non-voided time windows and captured account ownership. No reporting tables, notifications or background services are added. Office Reports includes a single-day report filtered by worker/job/vehicle and a selected-worker report over inclusive dates. My report uses the authenticated account's captured work-session ownership; current worker-account relinking cannot transfer historical report access. Resource selectors use historical work snapshots, expose only IDs/labels and support search and pagination. Source-work buttons appear only with independently authorized work access; report access alone does not grant source-record access.

| Permission | Default roles |
| --- | --- |
| reports.office.read / reports.office.export | Admin, clerk, supervisor |
| reports.own.read / reports.own.export | Worker |

Guests have no report access by default. Configured office report grants still require existing guest access/login policy and `app.access`. Own reports always require authentication. CSV requires both the corresponding view and export grants, checked on every request. Own rows, totals and CSV omit other workers, account/actor IDs, customer contacts, office job notes and audit/security data.

### Calculations and definitions

- Dates use Asia/Kuala_Lumpur. Inclusive `from`/`to` become `[first day 00:00, day after last day 00:00)`. Sessions overlapping the window are included even when they start earlier. Completed time is clipped to that window and split at Malaysian midnight. A 23:00–01:00 session contributes one hour on each day.
- Voided sessions are excluded. Corrections are reflected on subsequent requests; the server uses derived queries and `Cache-Control: no-store`. Refresh current report reloads corrections while the screen is open; there is no background live refresh.
- PostgreSQL interval microseconds are summed as integers before conversion to machine-readable `completedSeconds` and `completedWorkerHours`. Display rounds a summed duration once to the nearest minute and shows hours/minutes; detail rows and CSV retain precise seconds. No payroll or overtime rules apply.
- Overall completed-session, job and worker counts are distinct among completed work contributing positive time to the filter. A session can have multiple daily rows but counts once overall. Daily counts are distinct within that day and must not be summed to obtain overall counts. Several workers sharing a vehicle add worker-hours, **not vehicle runtime**.
- Running sessions are counted separately. Their clipped elapsed time is provisional as of the single `responseAt` timestamp and never enters completed duration/counts. A running session can appear on multiple daily segments. Empty results mean no recorded work, not confirmed absence or job completion.
- Historical worker/vehicle rows use preserved snapshots, including registration when recorded. Planned site/title come from the linked job's current planning record. Initial actual site means the session's recorded site after any authorized correction. Each segment shows its latest location recorded strictly before segment end, carrying earlier applicable updates forward; later updates are excluded. Tied location timestamps use append sequence. A historical session's location entered after its actual end is not shown as an earlier visit. Device coordinates are not verified attendance.
- Summary totals, daily breakdown and detail rows use one read-only repeatable-read database snapshot. Assignments, locations and audit events do not multiply time. Pagination changes only detail rows, never full-filter totals.

### Report API, limits and CSV

`GET /api/reports/office?kind=daily&from=YYYY-MM-DD&to=YYYY-MM-DD` requires the same date on both sides; `kind=worker` additionally requires `workerId`. Office filters optionally include `workerId`, `jobId`, `vehicleId`. `GET /api/reports/own?from=...&to=...` derives account ownership and rejects a client-supplied worker/account ID; optional job/vehicle filters cannot reveal others' records. Append `.csv` to either report path for explicit full-filter export. `GET /api/report-resources?kind=worker|job|vehicle&search=...&page=...` requires office view permission.

Date ranges are bounded to 366 inclusive days. Detail/selector pages default to 20, maximum 100; page numbers are bounded to 100,000. Reports allow at most 10,000 daily segment rows, CSV at most 5,000. Exceeding either bound returns a clear error asking for narrower filters; nothing is silently truncated. CSV ignores visible-page pagination, exports every matching completed/running segment, and includes business date, timezone, UTC timestamps with explicit Z, precise completed/provisional seconds, state and worker/office/guest attribution. UTF-8 BOM, CRLF records and correct quoting preserve text; formula-leading characters after whitespace are neutralized with a leading apostrophe. Treat exported working records as private company data.

### Migration and startup on this Windows workstation

Preserve `.env` and existing data. From `D:\GitHub\company-system\wee-chin-crane-system`, start the existing ignored local cluster only if stopped:

```powershell
& D:\PostgreSQL\17\bin\pg_ctl.exe -D .local\pgdata -l .local\postgres.log -o '-h 127.0.0.1 -p 55432' start
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
# First administrator only, if none exists:
node D:\nodejs\node_modules\npm\bin\npm-cli.js run admin:create
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Open http://localhost:5173. Migration is incremental and rerunnable; do not reset the database. For tests create a separate empty `*_test` database and set `TEST_DATABASE_URL` as in Phase 6B above, then run `test`, `test:recovery` and `build` with the documented npm launcher. Local trust authentication is verification-only. Docker/restore was not rerun for Phase 6C; prior ARM64 exec-format failure remains recorded. ARM64 execution, native Pi, physical-phone GPS and release-specific restore remain pending. Workstation success does not establish production readiness; the next proposed phase is release validation in ROADMAP.md.

Phase 6C verification: **154 application tests (132 existing + 22 report), 3 recovery-tool tests, type checks and production build passed**. Desktop and phone workflows were checked using disposable records. Detailed attempts, calculation fixtures, evidence and cleanup are in VERIFICATION.md. Stop after Phase 6C; no push or deployment.

## Phase 7A — Current-release verification

No business features or migrations were added. The current isolated x86 Docker/Nginx HTTPS rehearsal and complete logical backup/restore are verified separately from the historical Phase 4B checks. See [VERIFICATION.md](VERIFICATION.md) for final results and attempts, [DEPLOYMENT.md](DEPLOYMENT.md) for repeat/native Pi commands and [RECOVERY.md](RECOVERY.md) for recovery-session policy. The [company acceptance checklist](ACCEPTANCE.md) is pending human testing.

On this Windows workstation, from this repository in a clean shell with Docker Desktop running and no production environment overrides:

```powershell
node scripts/verify-release.mjs --disposable
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
```

The rehearsal creates fresh labelled resources, uses only loopback port 9443, verifies the production backup functions and restores into a separate disposable database. Its cleanup removes only its own containers/network/volume/image tags and certificates/env; a restricted ignored test backup/result remains. Development `.env` and data are not used as fixtures. Application tests still require a separately created empty `*_test` PostgreSQL database as documented above. Migration/startup commands are unchanged; no new Phase 7A migration is needed.

Previous ARM64 exec-format failure remains historical. Current unchanged ARM64 API/web builds and emulated execution probes passed; full ARM64 stack, native Pi, LAN/VPN/firewall, real certificate trust/renewal, reboot/storage/power, off-device recovery, physical-phone GPS/manual sharing and staff acceptance remain pending. Phase 7B needs authorized Pi access, confirmed OS/architecture, hostname/LAN IP, VPN and certificate choices, storage/paths and off-device backup destination. Workstation results do not establish production readiness. No push or deployment.

## Repository layout after incremental reorganization

Browser code, entry HTML and Vite config now live in `frontend/`; API/CLI source is in `backend/src/`; production image and proxy assets are in `deploy/Dockerfile` and `deploy/nginx/`. Keep working from the repository root. One root npm package/lockfile, root SQL migrations, scripts/tests and root Compose files are intentional. Build outputs remain `dist/client` and `dist/server`. No database migration is introduced by these moves. See the exact [move map, verification and rollback](docs/restructuring.md).

On this Windows workstation, with the existing development database available:

```powershell
Set-Location 'D:\GitHub\company-system\wee-chin-crane-system'
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
# Build/start separately when needed:
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
node D:\nodejs\node_modules\npm\bin\npm-cli.js start
```

Create an administrator with `run admin:create` only for an empty initial installation; existing accounts are preserved. Standard npm commands on other hosts are unchanged. Production Compose commands still run from the root with the same explicit project, environment file and DB_VOLUME_NAME. Direct Docker/buildx commands must now specify `-f deploy/Dockerfile` with root context `.`. Never run fixture tests against development data.

## Internal modularity

Vehicle, maintenance, repair and breakdown mutations share the internal PostgreSQL lifecycle helper in `backend/src/transaction.ts`. Authorization, validation, workflow locks and audits remain owned by their existing feature modules. Startup/migration commands and API contracts are unchanged; no new migration or dependency is needed. See [scope, contracts and verification](docs/internal-modularity.md) and [shared-core/platform candidate inventory](docs/shared-core-candidates.md). Package adoption and desktop work are deferred.
