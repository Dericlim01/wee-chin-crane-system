# Historical baseline operational notes

Archived 12 November 2026 from commit 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf before the isolated worktree documentation refresh. No command below is a supported instruction or authorization. Current boundaries are in ../../RECOVERY.md and ../../DEPLOYMENT.md. Historical runtime results do not establish present readiness.

## Original RECOVERY.md

~~~text
# HISTORICAL ONLY — DO NOT EXECUTE: # Backup and recovery
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The scripts require Node 24. Default mode executes PostgreSQL tools inside the running Compose database container, keeping pg_dump/pg_restore and server on the same PostgreSQL major version. `pg_dump -Fc` produces a consistent logical snapshot while normal writes continue. No password is passed in command arguments or printed. Backups contain password hashes, audit data and (before restore invalidation) sessions: restrict directory access, encrypt off-device copies and limit access to recovery operators. A checksum detects damage; it is not a signature against a malicious replacement. Restore only trusted backups.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Backup
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Set absolute `BACKUP_DIR` and `BACKUP_KEEP` (number of successful verified archives to retain, default 14) in `.env.deploy`. Keep it outside the repository and shared directories. Keep `BACKUP_COMPOSE_PROJECT=fleet` and `BACKUP_COMPOSE_ENV_FILE=.env.deploy` consistent with startup. If using an override, keep `COMPOSE_PATH_SEPARATOR=|` and append it to `COMPOSE_FILE=compose.yaml|deploy/compose.production.yaml|storage.yaml` on both hosts.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```sh
# HISTORICAL ONLY — DO NOT EXECUTE: cd /srv/fleet/app # placeholder installation path
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/backup.mjs
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The command exits nonzero on failure. It writes an exclusive timestamp/UUID filename, checks nonempty output and pg_restore readability, and writes a byte-count/SHA-256 manifest alongside the dump. Copy **both** files. Retention prunes only regular, recognizable tool-named dumps with valid matching manifests/checksums inside the real configured directory. Foreign, corrupt and unrecognized files are left alone, so monitor disk space. Symlinks are rejected. A directory lock serializes backups; after a crash, verify no backup process is running and inspect `.fleet-backup.lock` before manually removing only that stale lock. It never cleans Docker volumes. POSIX new directories/files use 700/600; review existing directory permissions and Windows ACLs yourself.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Windows with the existing installed PostgreSQL tools can use local mode without Docker, keeping the existing `.env`:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: $env:BACKUP_MODE='local'
# HISTORICAL ONLY — DO NOT EXECUTE: $env:PG_BIN_DIR='D:\PostgreSQL\17\bin'
# HISTORICAL ONLY — DO NOT EXECUTE: $env:BACKUP_DIR='D:\ProtectedFleetBackups' # choose a private directory
# HISTORICAL ONLY — DO NOT EXECUTE: $env:BACKUP_KEEP='14'
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env scripts/backup.mjs
# HISTORICAL ONLY — DO NOT EXECUTE: # Restore uses the same server credentials, not the source database itself:
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env scripts/restore.mjs 'D:\ProtectedFleetBackups\<EXACT_BACKUP>.dump' fleet_restore_rehearsal_20261008
# HISTORICAL ONLY — DO NOT EXECUTE: Remove-Item Env:BACKUP_MODE,Env:PG_BIN_DIR,Env:BACKUP_DIR,Env:BACKUP_KEEP
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Local mode parses DATABASE_URL and passes credentials only through child environment variables. It requires CREATE DATABASE for restoration, and matching pg_dump/pg_restore/server major versions. Use ordinary host/database/user/password URL fields, not extra connection query options; for TLS PostgreSQL connections configure PostgreSQL `PGSSLMODE`/`PGSSLROOTCERT` environment variables. Do not put credentials into PowerShell history. The archive is streamed to a binary file, avoiding Windows shell binary-redirection corruption.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Example Pi cron entry, **to install later after agreeing paths and monitoring**, as the dedicated authorized Docker operator:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```cron
# HISTORICAL ONLY — DO NOT EXECUTE: 15 2 * * * cd /srv/fleet/app && /usr/bin/node --env-file=.env.deploy scripts/backup.mjs >> /srv/fleet/backup-status.log 2>&1
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Confirm Node's real absolute path. Configure rotation for this host log and a monitored cron mail/exit-status mechanism; actually check failed runs, latest successful backup age and off-device copy age. Docker log rotation does not rotate host logs. Copy verified dump+manifest to `<OFF_DEVICE_ENCRYPTED_BACKUP_DESTINATION>` after each success using approved encrypted transport, with independent retention. Backups on the same microSD/SSD do not protect against device failure or theft. Test recovery from the off-device copy periodically. No scheduler, recipient or remote account has been configured here.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Back up separately: `.env.deploy` and session/database secrets, certificate/key/CA material and renewal credentials, Compose overrides, source commit/release and lockfile, trusted CA distribution instructions, internal DNS/VPN/firewall configuration documentation and operator access. Keep these encrypted with recovery access available when the Pi is lost. Dumps do not contain PostgreSQL cluster roles, role passwords or server configuration; the Compose initialization recreates the `fleet` owner. No uploads exist in the current application.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Restore rehearsal and incident runbook
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The restore command accepts only a **new**, explicitly named `fleet_restore_<unique_suffix>` database. It validates the archive/manifest and matching major versions, uses CREATE DATABASE (fails if it exists), restores with exit-on-error and clears restored sessions/login-attempt counters. It does not drop databases, use --clean or overwrite any existing data. On failure a partially restored new database may remain: quarantine and inspect it; retry under another unique name. Never treat a zero exit as complete recovery without application checks.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```sh
# HISTORICAL ONLY — DO NOT EXECUTE: cd /srv/fleet/app
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/restore.mjs /secure/backup/<EXACT_BACKUP>.dump fleet_restore_rehearsal_20261008
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .env.deploy -p fleet exec -T db psql -U fleet -d fleet_restore_rehearsal_20261008 -v ON_ERROR_STOP=1 -c 'SELECT name FROM schema_migrations ORDER BY name;'
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .env.deploy -p fleet exec -T db psql -U fleet -d fleet_restore_rehearsal_20261008 -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM users; SELECT count(*) FROM role_permissions; SELECT count(*) FROM vehicles; SELECT count(*) FROM document_terms; SELECT count(*) FROM expiry_reminders; SELECT count(*) FROM reminder_reads; SELECT count(*) FROM maintenance_records; SELECT count(*) FROM maintenance_parts; SELECT count(*) FROM audit_log; SELECT count(*) FROM session;'
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: To test the restored app, use a **separate isolated test Compose project/volume**, with a trusted disposable certificate and loopback-only binding; never switch a running company API as a casual rehearsal. The current automated rehearsal in DEPLOYMENT.md restores fixtures into a second independently initialized Compose project/volume with fresh credentials and a verified different PostgreSQL system identifier. It compares all recovery tables exactly, starts the recovered API/Nginx with the same immutable application images, signs in, checks permissions/renewal history/reminders/read state and confirms session invalidation. Recovery guard tests cover retention validation; the rehearsal validates the produced archive and refusal to overwrite. Configurable retention pruning remains implemented in the backup tool; this rehearsal does not claim a real scheduled retention cycle. Use company-data rehearsals only in a restricted environment with approved handling of personal data.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: For a real incident, before any destructive action:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: 1. Identify the failed device, intended Compose project, database/volume, backup timestamp, software version, PostgreSQL major and recovery operator. Confirm the backup SHA/manifest, source availability and off-device copy; preserve the original storage. Record recovery point and expected lost writes.
# HISTORICAL ONLY — DO NOT EXECUTE: 2. Block application access/stop writes (`docker compose --env-file .env.deploy -p fleet stop web api`). If the database is readable, take one final verified backup. Do not delete the old database or volume.
# HISTORICAL ONLY — DO NOT EXECUTE: 3. Prepare protected replacement storage and a **new** volume name on the recovery installation. Explicitly create the approved replacement external volume, run images-only preflight, then initialize only PostgreSQL (`docker compose --env-file .env.deploy -p fleet up -d --no-build db`), then run restore into a new `fleet_restore_<incident_suffix>` name. Check versions, table counts, migration ledger, owner/access and cleared sessions. Restore the matching release first; review any forward migrations separately.
# HISTORICAL ONLY — DO NOT EXECUTE: 4. Create a protected Compose override selecting that new database for BOTH api and migrate:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```yaml
# HISTORICAL ONLY — DO NOT EXECUTE: # recovery.yaml; replace the unique database suffix after verifying the restore.
# HISTORICAL ONLY — DO NOT EXECUTE: services:
# HISTORICAL ONLY — DO NOT EXECUTE:   api:
# HISTORICAL ONLY — DO NOT EXECUTE:     environment:
# HISTORICAL ONLY — DO NOT EXECUTE:       DATABASE_URL: postgres://fleet:${POSTGRES_PASSWORD}@db:5432/fleet_restore_incident_suffix
# HISTORICAL ONLY — DO NOT EXECUTE:   migrate:
# HISTORICAL ONLY — DO NOT EXECUTE:     environment:
# HISTORICAL ONLY — DO NOT EXECUTE:       DATABASE_URL: postgres://fleet:${POSTGRES_PASSWORD}@db:5432/fleet_restore_incident_suffix
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: 5. Only after the operator approves the exact recovered database, set RECOVERY_DATABASE and BACKUP_DATABASE to that same name, and keep `COMPOSE_PATH_SEPARATOR=|` with `COMPOSE_FILE=compose.yaml|deploy/compose.production.yaml|recovery.yaml` in the protected env file. Run `node --env-file=.env.deploy scripts/production-check.mjs`, then start with `docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180`. Keep all three files on subsequent commands; explicit -f arguments replace COMPOSE_FILE and must include the production override. The old two-file example omitted immutable production controls and is superseded. Run trusted HTTPS login/logout, account/guest/permission checks, representative vehicles, current and prior document terms, applicability, reminder/read state and audit checks. Reminder startup recomputes the current date, so stale reminders may become inactive as designed. Check real LAN/VPN DNS, allowed/denied network paths and certificate trust. Confirm backup scheduling now targets the recovered database before resuming writes.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The backup tooling's Compose source defaults to `fleet`. For a promoted recovery database, set `BACKUP_DATABASE=fleet_restore_<incident_suffix>` in `.env.deploy`; the subsequent backup must include new writes. Document the override/name for future operators. There is no destructive restore command here: keeping both old and recovered data is safer. Any later removal of old storage/database needs a separate explicit decision after verification.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Future microSD → SSD migration
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: 1. Agree a maintenance window, stop web/API writes, take a final dump, validate its manifest/readability and copy it off-device. Rehearse restoration first.
# HISTORICAL ONLY — DO NOT EXECUTE: 2. Prepare a reliable SSD, filesystem/mount and protected storage directory; verify capacity, boot/mount ordering and ownership. Do not place database files or secrets on a broadly writable share. Keep microSD intact.
# HISTORICAL ONLY — DO NOT EXECUTE: 3. Use a new database volume on SSD-backed Docker storage, or the explicit storage override described in DEPLOYMENT.md. Inspect resolved mounts and ensure the SSD is actually mounted before starting PostgreSQL. Prefer logical restoration into a new database; do not copy a live PostgreSQL data directory. A physical offline migration requires matching PostgreSQL versions and preserved ownership/modes.
# HISTORICAL ONLY — DO NOT EXECUTE: 4. Restore, verify representative data and sessions/permissions, run migrations with the matching release, start HTTPS, inspect all health checks/logs and test restart/reboot plus backups to a separate device.
# HISTORICAL ONLY — DO NOT EXECUTE: 5. Resume writes only after checks pass. Retain original microSD read-only/offline and its backup until the new setup and a subsequent SSD backup/restore are verified. Decide rollback carefully once new writes exist; do not silently return to stale microSD data.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Phase 5A adds maintenance/part tables to complete logical database dumps. Check representative summaries, maintenance DATE values, exact parts, void metadata and maintenance audit history in the restored application as well as the counts above. The historical Phase 4B restore rehearsal predates migration 005; Phase 5A did not rerun Docker/restore verification with maintenance fixtures. Perform that rehearsal before live use of the new release.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Current-release restoration (Phase 7A)
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: `node scripts/verify-release.mjs --disposable` rehearses the complete current schema using the production `backup.mjs`/`restore.mjs` functions and matching PostgreSQL 17 container tools. It restores into new `fleet_restore_phase7a_<id>` and selects it for **both** migrate and api. Every public application table is compared exactly, including relationships, JSON identities, timestamps, audit values and versions; only session/login-attempt tables are excluded because clearing is intentional. HTTPS authentication, read states, histories, maintenance links/voids, repairs/triage, assignments/reservations, corrected/voided/running work, locations and daily/worker/own reports/CSV are checked. Independently fixed totals and new job/breakdown/repair references, worker IDs, location sequence and audit IDs go beyond row counts. Reminder startup does not duplicate notifications.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: **Recovery sessions are invalidated, not resumed.** Dumps contain sessions; the existing restore policy truncates `session` and `login_attempts` before recovered startup. Old cookies no longer identify a user, even with unchanged SESSION_SECRET. Accounts/password hashes, permissions/settings and personal notification read states are preserved. Ask users to sign in again. Do not manually reinsert sessions; rotate secrets separately if compromise is suspected. Clearing rate limits is explicit recovery behavior; private network protections remain required.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The script retains a protected, ignored disposable dump/manifest and evidence; it removes its database volume/env/certificate. This is test data, **not** a company or off-device backup. The printed `result.json` records file, dates, table checksums and checks. Keep directory access restricted. Real backups use protected BACKUP_DIR outside the checkout plus encrypted off-device copies; actual copying, scheduling and failure monitoring remain pending.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Eventual Pi commands, after agreeing protected paths and separately authorizing the matching release:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```sh
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/backup.mjs
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/restore.mjs /protected/backups/<EXACT_BACKUP>.dump fleet_restore_<UNIQUE_SUFFIX>
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Replace placeholders before execution. Never restore to `fleet`, development or an existing database. Follow the incident runbook before switching connections: check migration ledger, cleared sessions, representative identities/relationships and independently expected reports; authenticate over trusted HTTPS; verify new identifiers and reminder deduplication. Keep original database/storage intact. Workstation success does not prove native Pi, recovery from another device, certificate/key recovery, reboot or company acceptance.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Repository layout compatibility — 20 October 2026
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Recovery scripts remain in root `scripts/`; Compose, migration files and environment examples remain at the root. Continue invoking recovery from the root with the exact same project/env/volume/override settings. Only source and image/proxy assets moved; the backup format and recovery session-invalidation policy are unchanged. No database restore is needed to roll back a source-directory move. Use the private original-file snapshot and guarded rollback described in [docs/restructuring.md](docs/restructuring.md); do not reset data or select another volume.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Current release recovery guard
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Use the complete immutable production file list and matching release IDs/revision from [docs/environments.md](docs/environments.md). Keep old storage intact. A recovered database override must set the same explicit fleet_restore_* name for API and migrate and in RECOVERY_DATABASE; append it after the root/production files in COMPOSE_FILE. Run full production-check before application startup. Unknown applied migration names are rejected at preflight and by migration startup; an incompatible old image cannot be used as a casual rollback. No down migration, DROP or overwrite is automated. Use a compatible staged rollback artifact or a tested new-volume restore during a maintenance window. Release images/configuration/certificates and off-device decryption material are recovery inputs, separate from the dump.
~~~

## Original DEPLOYMENT.md

~~~text
# HISTORICAL ONLY — DO NOT EXECUTE: # Private deployment preparation and release verification
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: These are preparation commands, not authorization to deploy. Nothing configures the company router, VPN, DNS, firewall or certificate accounts. Replace all example values after the network owner confirms them. Keep the existing development `.env` intact.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Configuration and startup
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Current production merges root compose.yaml with deploy/compose.production.yaml via the portable COMPOSE_FILE list in .env.deploy.example. It requires preloaded immutable images, matching release revision/architecture and an existing external DB_VOLUME_NAME. Do not merge development/integration definitions. Keep the existing project, secrets and volume identity. Full exact startup, release/upgrade/rollback and environment commands are maintained in [docs/environments.md](docs/environments.md). Main is currently unborn; a real identified release requires owner-authorized source versioning first. No deployment is performed here.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: From the protected root checkout, after loading/verifying an approved image bundle and provisioning .env.deploy/certificates:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```sh
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/production-check.mjs --config-only
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/production-check.mjs --images-only
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 120 db
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.env.deploy scripts/production-check.mjs
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: First installation requires explicit creation of the approved external volume; never create a replacement/change its name during an upgrade. Configuration-only checks do not establish runtime success. Images-only checks happen before DB startup; full checks additionally reject ahead-of-image schemas. The API/migration entrypoint independently refuses unknown applied migrations. API/web remain non-root, read-only with dropped capabilities; only explicit Nginx HTTPS is published. Health/restart/migration gates and 10 MB × 3 log rotation remain. PostgreSQL remains 17; no data conversion or upload subsystem. The original named-volume identity and root path resolution are retained. Optional SSD bind overrides require PRODUCTION_STORAGE_PATH matching the protected mount; see recovery instructions.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Production certificate files remain CERT_DIR/fullchain.pem and privkey.pem, readable by Nginx UID/GID 101 only as needed (root:101, 640 on Linux). Keep secrets/certificates outside guest shares and Git, with private env files mode 600. Validate actual trust/expiry/renewal and routing; do not print rendered Compose config or inspect environment values. Compose administrators have root-equivalent access to container secrets.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## DNS, certificates, VPN and firewall checklist
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: - Internal DNS must resolve `<REAL_INTERNAL_HOSTNAME>` to `<PI_LAN_IP>`. VPN clients need that same DNS resolution and an authorized route to the application. Split DNS is suitable; an internal hostname alone does not provide access control.
# HISTORICAL ONLY — DO NOT EXECUTE: - Use a certificate whose SAN matches the hostname and whose chain is trusted by every office computer and worker phone. A managed private CA works for internal names: distribute its root securely, protect CA signing keys separately, automate renewal and reload Nginx after replacement. Do not train users to bypass TLS warnings.
# HISTORICAL ONLY — DO NOT EXECUTE: - Alternatively use a real domain you control and a public certificate issued with DNS-01 validation. This does not require public HTTP exposure or public application DNS. It requires restricted DNS API credentials, automated renewals and Nginx reloads; certificates appear in public certificate transparency logs. `.internal` example names cannot receive public certificates. Decide the real domain before choosing this route. See the [Let's Encrypt DNS-01 documentation](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge).
# HISTORICAL ONLY — DO NOT EXECUTE: - After replacing certificate files, recreate web with `docker compose --env-file .env.deploy -p fleet up -d --force-recreate --no-deps web`; check trusted HTTPS from actual LAN/VPN devices and monitor expiry/renewal failures. A directory mount permits atomic file replacement. Keep private keys restricted to Nginx and the renewal operator.
# HISTORICAL ONLY — DO NOT EXECUTE: - Firewall policy: allow TCP 443 to the specific Pi address only from approved LAN/VPN sources; no internet port forwarding. Do not allow 3000 or 5432. Permit administration separately only from an authorized management source. Do not expose Docker's daemon. Docker-published ports can bypass ordinary host firewall expectations: verify Docker-aware filtering and test from allowed AND denied networks, including IPv6. See [Docker firewall documentation](https://docs.docker.com/engine/network/packet-filtering-firewalls/). Loopback testing here cannot prove the company firewall.
# HISTORICAL ONLY — DO NOT EXECUTE: - Restrict VPN clients to the app address/port and necessary DNS rather than the whole LAN; enforce with server-side routing/firewall policy, not client routes alone. VPN choice, device management, revocation and allowed users remain undecided. No VPN/router/firewall commands have been applied.
# HISTORICAL ONLY — DO NOT EXECUTE: - Confirm time synchronization, correct dates, UPS/power-loss protection, endurance microSD health, free space, reboot behavior, backup alerts and recovery ownership before company use. Agree recovery point/time targets and test restoration periodically. Health checks do not automatically alert an operator.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Historical Phase 4B Windows Docker rehearsal
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: This uses only project `fleet-phase4b-verify`, named volume `fleet_phase4b_verify_db`, loopback port 9443 and a two-day disposable certificate. It does not change hosts files or trust stores. The HTTPS test uses a private DNS lookup callback and trusts only that certificate; TLS verification stays enabled. Do not use these fixtures/certificates in company deployment.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: cd D:\GitHub\company-system\wee-chin-crane-system
# HISTORICAL ONLY — DO NOT EXECUTE: New-Item -ItemType Directory -Force .local/phase4b/certs | Out-Null
# HISTORICAL ONLY — DO NOT EXECUTE: node -e "const fs=require('fs'),c=require('crypto');if(!fs.existsSync('.local/phase4b/deploy.env'))fs.writeFileSync('.local/phase4b/deploy.env',['POSTGRES_PASSWORD='+c.randomBytes(24).toString('hex'),'SESSION_SECRET='+c.randomBytes(48).toString('hex'),'APP_ORIGIN=https://fleet.test:9443','FLEET_HOSTNAME=fleet.test','PRIVATE_BIND_IP=127.0.0.1','HTTPS_PORT=9443','CERT_DIR=./.local/phase4b/certs','DB_VOLUME_NAME=fleet_phase4b_verify_db','BACKUP_COMPOSE_PROJECT=fleet-phase4b-verify','BACKUP_COMPOSE_ENV_FILE=.local/phase4b/deploy.env','BACKUP_DIR=./.local/phase4b/backups','BACKUP_KEEP=2'].join('\n'))"
# HISTORICAL ONLY — DO NOT EXECUTE: docker run --rm --user 0 --mount "type=bind,source=$($PWD.Path)\.local\phase4b\certs,target=/certs" --entrypoint openssl postgres:17-bookworm req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=fleet.test -addext subjectAltName=DNS:fleet.test -keyout /certs/privkey.pem -out /certs/fullchain.pem
# HISTORICAL ONLY — DO NOT EXECUTE: docker run --rm --user 0 --mount "type=bind,source=$($PWD.Path)\.local\phase4b\certs,target=/certs" --entrypoint sh postgres:17-bookworm -c 'chown 101:101 /certs/privkey.pem /certs/fullchain.pem; chmod 640 /certs/privkey.pem /certs/fullchain.pem'
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.local/phase4b/deploy.env scripts/deploy-check.mjs
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify config --quiet
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify build
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify up -d --wait --wait-timeout 120
# HISTORICAL ONLY — DO NOT EXECUTE: node --env-file=.local/phase4b/deploy.env scripts/verify-deployment.mjs --disposable
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify down
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Use a fresh rehearsal volume on a new run, or retain its matching generated env file; **do not regenerate its password while reusing initialized PostgreSQL storage**. The test script is deliberately restricted to this named project/volume and known fixture accounts. It leaves its backups, certificate, recovery database and disposable volume for inspection; down removes only project containers/network, without deleting storage. If interrupted during restored-app testing, start again with the base Compose file to select the source `fleet` database. Never point this script at a company environment.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Separate ARM64 build commands (require a native ARM64 builder or already configured emulator):
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target api -t fleet-phase4b-arm64-api --load .
# HISTORICAL ONLY — DO NOT EXECUTE: docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target web -t fleet-phase4b-arm64-web --load .
# HISTORICAL ONLY — DO NOT EXECUTE: docker run --rm --platform linux/arm64 --entrypoint node fleet-phase4b-arm64-api -p process.arch
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Even successful emulation does not verify native Pi behavior. Rehearse the full stack, HTTPS, restores, storage, reboot and actual phones on the Pi before authorization to go live.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Current-release rehearsal (Phase 7A)
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Use the current script rather than the historical Phase 4B fixture script. Requires an installed/running Linux Docker engine with Compose v2, Node 24 and repository npm dependencies. Run in a private operator-owned directory. It creates a fresh uniquely named project and labelled volume, random secrets, loopback-only `https://fleet.test:9443`, and a two-day certificate trusted only by its HTTPS client. Port 9443 must be free. No hosts file, trust store, production certificate, DNS/VPN/firewall or emulation settings are changed. A certificate helper sets permissions on only the two disposable certificate files; production API/web remain unprivileged.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: cd D:\GitHub\company-system\wee-chin-crane-system
# HISTORICAL ONLY — DO NOT EXECUTE: docker version
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose version
# HISTORICAL ONLY — DO NOT EXECUTE: docker buildx ls
# HISTORICAL ONLY — DO NOT EXECUTE: # If installed Desktop is stopped: docker desktop start
# HISTORICAL ONLY — DO NOT EXECUTE: # Use a fresh shell without COMPOSE_FILE, COMPOSE_PROJECT_NAME, DOCKER_DEFAULT_PLATFORM,
# HISTORICAL ONLY — DO NOT EXECUTE: # DATABASE_URL, DB_VOLUME_NAME, BACKUP_MODE or BACKUP_DATABASE overrides.
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run verify:production
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The script distinguishes Compose syntax, image build and runtime; checks fresh migrations/readiness, failed-migration dependency gating and fail-closed API startup; Nginx static assets, secure sessions, CSRF/Origin, role/guest rules; complete current workflows and persistence; reminder deduplication; production backup/restore, restored API/reports and sequence generation. Dates are relative to the captured Malaysian date in `result.json`. Independent completed expectations: 14,400 seconds, three sessions, four daily segments (one and three worker-hours). A separate running worker remains provisional and excluded.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Evidence is under printed ignored `.local/phase7a-<id>/`: build/startup/failure logs, image identities, table checksums/counts, fixture dates/results and a disposable dump/manifest. Windows ACL inheritance is removed **only on this new directory**, granting the current user and SYSTEM; Linux mode is 700 and backup files 600. Secrets/cookies are not printed. Finally it removes its containers/network, verifies its unique volume ownership label before exact removal, removes its image tags and disposable env/certificates, and preserves backup/evidence. No volume prune or `down -v` is used. The deliberately precreated labelled volume can produce Compose's "not created by Docker Compose" warning; ownership is verified separately. Failed attempts are not passes. If interrupted, inspect the exact manifest project/volume and ownership label before manual cleanup; never clean other resources or reuse initialized storage with a different password.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Separate ARM64 commands (existing native builder/emulator required; do not install privileged emulation during rehearsal):
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target api -t fleet-phase7a-arm64-api --load .
# HISTORICAL ONLY — DO NOT EXECUTE: docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target web -t fleet-phase7a-arm64-web --load .
# HISTORICAL ONLY — DO NOT EXECUTE: docker image inspect fleet-phase7a-arm64-api --format '{{.Os}}/{{.Architecture}}'
# HISTORICAL ONLY — DO NOT EXECUTE: docker run --rm --platform linux/arm64 --entrypoint node fleet-phase7a-arm64-api -p process.arch
# HISTORICAL ONLY — DO NOT EXECUTE: docker run --rm --platform linux/arm64 --entrypoint nginx fleet-phase7a-arm64-web -v
# HISTORICAL ONLY — DO NOT EXECUTE: # Remove only these verification tags when finished:
# HISTORICAL ONLY — DO NOT EXECUTE: docker image rm fleet-phase7a-arm64-api fleet-phase7a-arm64-web
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The prior `/bin/sh: exec format error` at `RUN npm ci` remains historical. Both stages naturally use the requested target platform; there is no hard-coded amd64 build stage. Failure to execute `/bin/sh` before npm runs points to unavailable/malfunctioning cross-architecture execution rather than dependency compilation. Phase 7A's existing emulator ran ARM64 Node, unchanged API/web Dockerfile targets built for linux/arm64, and Node/Nginx probes executed. No platform workaround or host/emulation change was needed. This is emulated build/probe evidence, **not an ARM64 full-stack or native Pi rehearsal**.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ### Repeat current integration and production-layout verification
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Use a clean shell and installed Docker/Node tooling; no existing PostgreSQL cluster is needed. Both tools generate isolated projects/volumes and preserve .env.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```powershell
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
# HISTORICAL ONLY — DO NOT EXECUTE: node D:\nodejs\node_modules\npm\bin\npm-cli.js run verify:production
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The current production mode verifies the fully merged override, immutable images/platform/revision, external storage, schema-ahead preflight/startup rejection, HTTPS workflows and current backup restoration. Its revision value is a disposable fixture identity, not a Git release. Historical root-only verify-release remains available as source-build rehearsal. Detailed current evidence is in VERIFICATION.md.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Phase 7B native Pi rehearsal — pending
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Confirm authorized Pi access, 64-bit OS/architecture, Docker/Compose/Node versions, protected installation/storage paths and free space. Do not run on the company server without separate authorization. On an isolated Pi rehearsal with Node 24 dependencies already available:
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ```sh
# HISTORICAL ONLY — DO NOT EXECUTE: uname -m
# HISTORICAL ONLY — DO NOT EXECUTE: cat /etc/os-release
# HISTORICAL ONLY — DO NOT EXECUTE: docker version
# HISTORICAL ONLY — DO NOT EXECUTE: docker compose version
# HISTORICAL ONLY — DO NOT EXECUTE: docker info --format '{{.Architecture}}'
# HISTORICAL ONLY — DO NOT EXECUTE: node --version
# HISTORICAL ONLY — DO NOT EXECUTE: df -h
# HISTORICAL ONLY — DO NOT EXECUTE: # From the private checkout, in a clean shell without production overrides:
# HISTORICAL ONLY — DO NOT EXECUTE: node scripts/verify-release.mjs --disposable
# HISTORICAL ONLY — DO NOT EXECUTE: ```
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The script selects the native engine architecture; a confirmed ARM64 engine builds/runs ARM64 services. Loopback TLS does not prove phone trust or company networking. After agreeing `<REAL_INTERNAL_HOSTNAME>`, `<PI_LAN_IP>`, VPN routes/DNS, certificate approach and off-device destination, separately prepare `.env.deploy` and use the startup commands above. Remaining gates: actual LAN/VPN allowed/denied paths, trusted office/phone HTTPS and renewal, native resource/storage/reboot/power behavior, off-device restore, physical GPS/manual WhatsApp and [company acceptance](ACCEPTANCE.md). No production-readiness declaration is made.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ## Repository layout compatibility — 20 October 2026
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The image definition is now `deploy/Dockerfile` and its proxy assets are in `deploy/nginx/`. Root `compose.yaml` explicitly selects that Dockerfile with its original root build context. All Compose startup/recovery commands above remain root-relative. Do not cd into deploy/ for operations. Keep the same --env-file, -p project, DB_VOLUME_NAME, certificate/backup directories and any storage override. This source move does not migrate storage. Direct buildx examples above now include -f deploy/Dockerfile; historical verification command text describes the former layout. See [the move record](docs/restructuring.md).
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: ### Optional browser regression checks
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: Run npm run verify:production -- --browser (use the documented Windows npm launcher). It uses an existing Chrome/Edge executable on this workstation; elsewhere set VERIFY_BROWSER_EXECUTABLE to the absolute existing Chromium executable path. It never installs a browser. The helper creates a new private profile within that run, binds debugging to loopback, maps only fleet.test inside that browser, pins only the disposable certificate public key, and removes its profile/process on completion. It does not change the system hosts file, trust store or TLS settings. Screenshots/results remain private under the run directory. Desktop 1440x1000 and emulated phone 390x844 cover lazy feature screens, admin/worker/guest navigation and denied geolocation with text retained; this is neither physical-phone GPS nor human acceptance.
# HISTORICAL ONLY — DO NOT EXECUTE:
# HISTORICAL ONLY — DO NOT EXECUTE: The current restore rehearsal uses a second fresh project/network/volume and new database/session credentials, verifies a different PostgreSQL system identifier, and runs the same immutable images against the restored database. Both source/recovery resources are ownership-checked and removed. Backups remain restricted ignored fixture data, not company/off-device backups. See VERIFICATION.md for actual outcomes rather than assuming this procedure passed.
~~~
