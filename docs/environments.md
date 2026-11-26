# Baseline environments and functional testing

Monthly booking support additionally requires **016_monthly_jobs.sql**. It defaults existing jobs to daily and permits multiple reservation periods for a resource returning to the same monthly job. See [Monthly jobs](monthly-jobs.md). No migration to the configured company database is performed as part of the source changes.

Consolidated 14 November 2026 for source commit 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf. These instructions describe that selected code, not the preserved later recovery-v2 candidate. No existing database or deployment is authorized.

## Single development workspace

The development workspace is D:/GitHub/company-system/wee-chin-crane-system on main at the selected commit. The baseline worktree was removed through Git after all required consolidation checks passed. The existing .env and database storage are retained unchanged; .env is ignored and was not used as the verification connection target. Removed later source and useful verification artifacts are preserved outside active source. Generated node_modules, dist and verification cache remain ignored.

One root npm package is retained. Use Node 24 and the committed package-lock.json. No lint script or framework exists.

## Database-free commands

From a clean verification terminal, without database/PG/Compose/Node preload overrides. Set production mode explicitly for the build so the preserved .env cannot select development mode:

~~~powershell
npm ci
$env:NODE_ENV = 'production'
npm run build
Remove-Item Env:NODE_ENV
node --import tsx --test tests/transaction.test.ts
npm run test:recovery
npm run test:release-tools
npm run test:environment-tools
npm run test:dev
~~~

The mock unit suite does not connect to PostgreSQL. The tooling suites deliberately exercise invalid-argument/invalid-target rejection before database/resource operations; some create and remove their own synthetic temporary files. They are not successful backup/restore or integration tests.

npm test is not an unguarded unit command. scripts/test-application.mjs requires the generated run/database/account/private-host URL and PostgreSQL system identifier. Do not bypass it with tests/*.test.ts against an existing database.

## Exact startup behavior

| Entry point | What it does |
| --- | --- |
| npm run dev | Reads the preserved .env for the TypeScript API. Uses tsx watch for backend source edits, excluding node_modules so dependencies loaded on the first request do not restart the API. Starts Vite separately with loopback binding and /api proxy to port 3000. Does not run migrations. |
| npm start | Reads the preserved .env and runs dist/server/index.js. API only, not a frontend server. Does not run migrations. |
| npm run migrate | Legacy command using the preserved .env; not for disposable testing. Runs tsx --env-file=.env backend/src/migrate.ts. Connects to that resolved target and applies all pending root SQL files in one transaction under an advisory lock. Writes schema and ledger. |
| npm run admin:create | Legacy interactive bootstrap against the preserved .env database; not for disposable testing. Creates the first active admin and audit entry. Password is not accepted in argv or echoed. |
| node dist/server/start.js | Docker API entry point. Automatically runs migrations before importing the API. Do not invoke against an unreviewed target. |
| backend/src/index.ts / compiled index.js | Starts reminders and periodic session/login cleanup as well as the API. Launching it can write database data. |

The active worktree now includes 012_vehicle_types.sql, 013_vehicle_measurements.sql, 014_vehicle_subtypes.sql and 015_job_other_assignments.sql after migrations 001–011; see [vehicle-types.md](vehicle-types.md) and [job-selections.md](job-selections.md). These are distinct from the archived document-category 012–015 candidates and are not interchangeable with them. The migration ledger records filenames, not file hashes. Ahead/unknown ledger entries are rejected. Old application code must not be started against a schema upgraded by the retained 012–015 candidate without a separate compatibility review.

The API needs DATABASE_URL and SESSION_SECRET of at least 32 characters that is not a REPLACE placeholder. APP_ORIGIN defaults to http://localhost:5173. Set NODE_ENV=development and PORT=3000 for the host setup. Production requires HTTPS and uses different exposure/cookie settings.

Node --env-file does not override existing process variables. The operator must use a clean terminal and independently review the final environment. Refuse inherited PG*, DATABASE_URL, TEST_DATABASE_URL, COMPOSE_*, DEV_*, BACKUP_*, production/session/origin overrides and NODE_OPTIONS rather than printing them or assuming .env wins.

## Disposable manual testing — separate target approval required

The preserved .env is not a test configuration. Do not overwrite it, copy its database credentials, or run the legacy npm dev/start/migrate/admin:create commands for fixture testing. No manual test server or persistent test accounts were created during consolidation.

1. Choose a new unique Compose project, database, role, volume and unused loopback database port. Verify API 3000 and frontend 5173 are free; do not stop another application to obtain them.
2. After configuration/setup approval, create a new private .env.manual from .env.example with unique DEV_DATABASE_NAME, DEV_DATABASE_USER, DEV_DB_VOLUME_NAME and DEV_DB_PORT. Use a fresh test-only password, matching DATABASE_URL/POSTGRES_PASSWORD, fresh SESSION_SECRET, NODE_ENV=development, PORT=3000 and APP_ORIGIN=http://localhost:5173. This file is ignored by the existing .gitignore. Do not change .env.
3. Start from a clean terminal. Node --env-file does not override inherited variables. Refuse unreviewed PG*, DATABASE_URL, session/origin, Compose, production and Node-preload overrides. Independently verify the exact resolved test target before any PostgreSQL-capable command.
4. Check that the chosen project/network/volume do not exist. Use only deploy/compose.development.yaml with --env-file .env.manual and the explicit new project. Do not use the legacy compose.dev.yaml or merge production definitions.
5. After explicit disposable-database creation approval, start only that new database service. Verify its database/user/cluster identity and volume mount, and satisfy target-specific migration/backup requirements before initialization. No existing host database may be selected.

Future command forms below are not permission to execute them now. Resolve all placeholders privately, check every native exit code and stop on ambiguity:

~~~powershell
$project = '<APPROVED_NEW_FLEET_BASELINE_PROJECT>'
$database = '<APPROVED_NEW_DATABASE>'
$role = '<APPROVED_NEW_ROLE>'
$volume = '<APPROVED_NEW_VOLUME>'
docker volume ls -q --filter "name=^$volume$"
docker ps -aq --filter "label=com.docker.compose.project=$project"
docker network ls -q --filter "name=^${project}_default$"
docker compose --env-file .env.manual -p $project -f deploy/compose.development.yaml config --quiet
~~~

Resource queries must succeed and return no existing resource. Do not print resolved secret-bearing Compose configuration. Only after creation approval:

~~~powershell
docker compose --env-file .env.manual -p $project -f deploy/compose.development.yaml up -d --wait db
docker compose --env-file .env.manual -p $project -f deploy/compose.development.yaml exec -T db psql -U $role -d $database -X -v ON_ERROR_STOP=1 -c "SELECT current_database(), current_user, system_identifier::text FROM pg_control_system();"
~~~

Compare observed database/user/mount with the approved settings and record the new cluster identity. Confirm that .env.manual selects precisely this new target. The baseline does not implement a generic wrong-target safety gate for arbitrary manual URLs.

After separate initialization/account/startup approval, use explicit configuration rather than the legacy npm scripts:

~~~powershell
node --import tsx --env-file=.env.manual backend/src/migrate.ts
node --import tsx --env-file=.env.manual backend/src/create-admin.ts
node node_modules/tsx/dist/cli.mjs watch --clear-screen=false --include="backend/src/**/*.ts" --exclude="**/node_modules/**" --env-file=.env.manual backend/src/index.ts
~~~

Bootstrap a synthetic administrator interactively. There is no default login. Use the supported admin/worker screens to create synthetic office accounts and linked/unlinked worker profiles. Do not enter real personnel/customer data.

In a second clean terminal, after frontend-startup approval:

~~~powershell
node --env-file=.env.manual node_modules/vite/bin/vite.js --config frontend/vite.config.ts --host 127.0.0.1 --port 5173 --strictPort
~~~

Open http://localhost:5173. Vite's API proxy expects loopback 3000. Vite may inspect the root .env as build/frontend configuration; keep secrets out of VITE_* variables and review exports before launch. The retained .env had no VITE_* keys during consolidation.

Use [../ACCEPTANCE.md](../ACCEPTANCE.md), recording role/device/date/results. Stop only your own foreground processes and exact disposable Compose project afterward. Do not use down -v or broad Docker cleanup, and do not delete any data volume without exact-resource approval.

## Disposable integration verification

Consolidation verified the existing command using Docker client/server 28.3.2:

~~~powershell
npm run test:integration -- --disposable
~~~

scripts/test-integration.mjs creates a unique project/network/database/account/password/labelled volume, exposes no database host port, attests the new PostgreSQL cluster and runs the application suites/tooling/build in containers. It accepts no existing target argument and checks ownership for cleanup. Its before-migration behavior is the selected older baseline, not the later enhanced backup gate. Review and authorize its exact resource/backup conditions before a run; do not represent newer safeguards as present.

The 14 November consolidation run passed 165 application tests, 19 tooling tests and the container build using a new disposable database. Its owned containers/network/volume/image were removed and credential file deleted; independent absence checks passed. See VERIFICATION.md for exact evidence. Optional npm run verify:production -- --browser creates additional synthetic HTTPS/browser/restore resources and requires its own review/approval. Neither command is a company deployment.

## Production and recovery separation

Root compose.yaml plus deploy/compose.production.yaml preserve an explicitly named external production volume, private API/database ports, Nginx HTTPS, immutable release image references and readiness/migration gates. Production Compose override support requires Compose v2.24.4 or later. No production volume or settings are changed here.

The baseline Docker migration/API startup can execute SQL automatically. That behavior is a warning, not permission to apply it to operational data. Do not treat baseline legacy backup scripts as a replacement for the later approved recovery security boundaries. See [../RECOVERY.md](../RECOVERY.md) and [../DEPLOYMENT.md](../DEPLOYMENT.md).

A source checkout is not a database rollback. No down migration, reset of company data, reuse of existing volumes, credential rotation or automatic retry is part of this task.
