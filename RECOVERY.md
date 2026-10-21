# Backup and recovery

The scripts require Node 24. Default mode executes PostgreSQL tools inside the running Compose database container, keeping pg_dump/pg_restore and server on the same PostgreSQL major version. `pg_dump -Fc` produces a consistent logical snapshot while normal writes continue. No password is passed in command arguments or printed. Backups contain password hashes, audit data and (before restore invalidation) sessions: restrict directory access, encrypt off-device copies and limit access to recovery operators. A checksum detects damage; it is not a signature against a malicious replacement. Restore only trusted backups.

## Backup

Set absolute `BACKUP_DIR` and `BACKUP_KEEP` (number of successful verified archives to retain, default 14) in `.env.deploy`. Keep it outside the repository and shared directories. Keep `BACKUP_COMPOSE_PROJECT=fleet` and `BACKUP_COMPOSE_ENV_FILE=.env.deploy` consistent with startup. If using an override, keep `COMPOSE_PATH_SEPARATOR=|` and append it to `COMPOSE_FILE=compose.yaml|deploy/compose.production.yaml|storage.yaml` on both hosts.

```sh
cd /srv/fleet/app # placeholder installation path
node --env-file=.env.deploy scripts/backup.mjs
```

The command exits nonzero on failure. It writes an exclusive timestamp/UUID filename, checks nonempty output and pg_restore readability, and writes a byte-count/SHA-256 manifest alongside the dump. Copy **both** files. Retention prunes only regular, recognizable tool-named dumps with valid matching manifests/checksums inside the real configured directory. Foreign, corrupt and unrecognized files are left alone, so monitor disk space. Symlinks are rejected. A directory lock serializes backups; after a crash, verify no backup process is running and inspect `.fleet-backup.lock` before manually removing only that stale lock. It never cleans Docker volumes. POSIX new directories/files use 700/600; review existing directory permissions and Windows ACLs yourself.

Windows with the existing installed PostgreSQL tools can use local mode without Docker, keeping the existing `.env`:

```powershell
$env:BACKUP_MODE='local'
$env:PG_BIN_DIR='D:\PostgreSQL\17\bin'
$env:BACKUP_DIR='D:\ProtectedFleetBackups' # choose a private directory
$env:BACKUP_KEEP='14'
node --env-file=.env scripts/backup.mjs
# Restore uses the same server credentials, not the source database itself:
node --env-file=.env scripts/restore.mjs 'D:\ProtectedFleetBackups\<EXACT_BACKUP>.dump' fleet_restore_rehearsal_20261008
Remove-Item Env:BACKUP_MODE,Env:PG_BIN_DIR,Env:BACKUP_DIR,Env:BACKUP_KEEP
```

Local mode parses DATABASE_URL and passes credentials only through child environment variables. It requires CREATE DATABASE for restoration, and matching pg_dump/pg_restore/server major versions. Use ordinary host/database/user/password URL fields, not extra connection query options; for TLS PostgreSQL connections configure PostgreSQL `PGSSLMODE`/`PGSSLROOTCERT` environment variables. Do not put credentials into PowerShell history. The archive is streamed to a binary file, avoiding Windows shell binary-redirection corruption.

Example Pi cron entry, **to install later after agreeing paths and monitoring**, as the dedicated authorized Docker operator:

```cron
15 2 * * * cd /srv/fleet/app && /usr/bin/node --env-file=.env.deploy scripts/backup.mjs >> /srv/fleet/backup-status.log 2>&1
```

Confirm Node's real absolute path. Configure rotation for this host log and a monitored cron mail/exit-status mechanism; actually check failed runs, latest successful backup age and off-device copy age. Docker log rotation does not rotate host logs. Copy verified dump+manifest to `<OFF_DEVICE_ENCRYPTED_BACKUP_DESTINATION>` after each success using approved encrypted transport, with independent retention. Backups on the same microSD/SSD do not protect against device failure or theft. Test recovery from the off-device copy periodically. No scheduler, recipient or remote account has been configured here.

Back up separately: `.env.deploy` and session/database secrets, certificate/key/CA material and renewal credentials, Compose overrides, source commit/release and lockfile, trusted CA distribution instructions, internal DNS/VPN/firewall configuration documentation and operator access. Keep these encrypted with recovery access available when the Pi is lost. Dumps do not contain PostgreSQL cluster roles, role passwords or server configuration; the Compose initialization recreates the `fleet` owner. No uploads exist in the current application.

## Restore rehearsal and incident runbook

The restore command accepts only a **new**, explicitly named `fleet_restore_<unique_suffix>` database. It validates the archive/manifest and matching major versions, uses CREATE DATABASE (fails if it exists), restores with exit-on-error and clears restored sessions/login-attempt counters. It does not drop databases, use --clean or overwrite any existing data. On failure a partially restored new database may remain: quarantine and inspect it; retry under another unique name. Never treat a zero exit as complete recovery without application checks.

```sh
cd /srv/fleet/app
node --env-file=.env.deploy scripts/restore.mjs /secure/backup/<EXACT_BACKUP>.dump fleet_restore_rehearsal_20261008
docker compose --env-file .env.deploy -p fleet exec -T db psql -U fleet -d fleet_restore_rehearsal_20261008 -v ON_ERROR_STOP=1 -c 'SELECT name FROM schema_migrations ORDER BY name;'
docker compose --env-file .env.deploy -p fleet exec -T db psql -U fleet -d fleet_restore_rehearsal_20261008 -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM users; SELECT count(*) FROM role_permissions; SELECT count(*) FROM vehicles; SELECT count(*) FROM document_terms; SELECT count(*) FROM expiry_reminders; SELECT count(*) FROM reminder_reads; SELECT count(*) FROM maintenance_records; SELECT count(*) FROM maintenance_parts; SELECT count(*) FROM audit_log; SELECT count(*) FROM session;'
```

To test the restored app, use a **separate isolated test Compose project/volume**, with a trusted disposable certificate and loopback-only binding; never switch a running company API as a casual rehearsal. The current automated rehearsal in DEPLOYMENT.md restores fixtures into a second independently initialized Compose project/volume with fresh credentials and a verified different PostgreSQL system identifier. It compares all recovery tables exactly, starts the recovered API/Nginx with the same immutable application images, signs in, checks permissions/renewal history/reminders/read state and confirms session invalidation. Recovery guard tests cover retention validation; the rehearsal validates the produced archive and refusal to overwrite. Configurable retention pruning remains implemented in the backup tool; this rehearsal does not claim a real scheduled retention cycle. Use company-data rehearsals only in a restricted environment with approved handling of personal data.

For a real incident, before any destructive action:

1. Identify the failed device, intended Compose project, database/volume, backup timestamp, software version, PostgreSQL major and recovery operator. Confirm the backup SHA/manifest, source availability and off-device copy; preserve the original storage. Record recovery point and expected lost writes.
2. Block application access/stop writes (`docker compose --env-file .env.deploy -p fleet stop web api`). If the database is readable, take one final verified backup. Do not delete the old database or volume.
3. Prepare protected replacement storage and a **new** volume name on the recovery installation. Explicitly create the approved replacement external volume, run images-only preflight, then initialize only PostgreSQL (`docker compose --env-file .env.deploy -p fleet up -d --no-build db`), then run restore into a new `fleet_restore_<incident_suffix>` name. Check versions, table counts, migration ledger, owner/access and cleared sessions. Restore the matching release first; review any forward migrations separately.
4. Create a protected Compose override selecting that new database for BOTH api and migrate:

```yaml
# recovery.yaml; replace the unique database suffix after verifying the restore.
services:
  api:
    environment:
      DATABASE_URL: postgres://fleet:${POSTGRES_PASSWORD}@db:5432/fleet_restore_incident_suffix
  migrate:
    environment:
      DATABASE_URL: postgres://fleet:${POSTGRES_PASSWORD}@db:5432/fleet_restore_incident_suffix
```

5. Only after the operator approves the exact recovered database, set RECOVERY_DATABASE and BACKUP_DATABASE to that same name, and keep `COMPOSE_PATH_SEPARATOR=|` with `COMPOSE_FILE=compose.yaml|deploy/compose.production.yaml|recovery.yaml` in the protected env file. Run `node --env-file=.env.deploy scripts/production-check.mjs`, then start with `docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180`. Keep all three files on subsequent commands; explicit -f arguments replace COMPOSE_FILE and must include the production override. The old two-file example omitted immutable production controls and is superseded. Run trusted HTTPS login/logout, account/guest/permission checks, representative vehicles, current and prior document terms, applicability, reminder/read state and audit checks. Reminder startup recomputes the current date, so stale reminders may become inactive as designed. Check real LAN/VPN DNS, allowed/denied network paths and certificate trust. Confirm backup scheduling now targets the recovered database before resuming writes.

The backup tooling's Compose source defaults to `fleet`. For a promoted recovery database, set `BACKUP_DATABASE=fleet_restore_<incident_suffix>` in `.env.deploy`; the subsequent backup must include new writes. Document the override/name for future operators. There is no destructive restore command here: keeping both old and recovered data is safer. Any later removal of old storage/database needs a separate explicit decision after verification.

## Future microSD → SSD migration

1. Agree a maintenance window, stop web/API writes, take a final dump, validate its manifest/readability and copy it off-device. Rehearse restoration first.
2. Prepare a reliable SSD, filesystem/mount and protected storage directory; verify capacity, boot/mount ordering and ownership. Do not place database files or secrets on a broadly writable share. Keep microSD intact.
3. Use a new database volume on SSD-backed Docker storage, or the explicit storage override described in DEPLOYMENT.md. Inspect resolved mounts and ensure the SSD is actually mounted before starting PostgreSQL. Prefer logical restoration into a new database; do not copy a live PostgreSQL data directory. A physical offline migration requires matching PostgreSQL versions and preserved ownership/modes.
4. Restore, verify representative data and sessions/permissions, run migrations with the matching release, start HTTPS, inspect all health checks/logs and test restart/reboot plus backups to a separate device.
5. Resume writes only after checks pass. Retain original microSD read-only/offline and its backup until the new setup and a subsequent SSD backup/restore are verified. Decide rollback carefully once new writes exist; do not silently return to stale microSD data.

Phase 5A adds maintenance/part tables to complete logical database dumps. Check representative summaries, maintenance DATE values, exact parts, void metadata and maintenance audit history in the restored application as well as the counts above. The historical Phase 4B restore rehearsal predates migration 005; Phase 5A did not rerun Docker/restore verification with maintenance fixtures. Perform that rehearsal before live use of the new release.

## Current-release restoration (Phase 7A)

`node scripts/verify-release.mjs --disposable` rehearses the complete current schema using the production `backup.mjs`/`restore.mjs` functions and matching PostgreSQL 17 container tools. It restores into new `fleet_restore_phase7a_<id>` and selects it for **both** migrate and api. Every public application table is compared exactly, including relationships, JSON identities, timestamps, audit values and versions; only session/login-attempt tables are excluded because clearing is intentional. HTTPS authentication, read states, histories, maintenance links/voids, repairs/triage, assignments/reservations, corrected/voided/running work, locations and daily/worker/own reports/CSV are checked. Independently fixed totals and new job/breakdown/repair references, worker IDs, location sequence and audit IDs go beyond row counts. Reminder startup does not duplicate notifications.

**Recovery sessions are invalidated, not resumed.** Dumps contain sessions; the existing restore policy truncates `session` and `login_attempts` before recovered startup. Old cookies no longer identify a user, even with unchanged SESSION_SECRET. Accounts/password hashes, permissions/settings and personal notification read states are preserved. Ask users to sign in again. Do not manually reinsert sessions; rotate secrets separately if compromise is suspected. Clearing rate limits is explicit recovery behavior; private network protections remain required.

The script retains a protected, ignored disposable dump/manifest and evidence; it removes its database volume/env/certificate. This is test data, **not** a company or off-device backup. The printed `result.json` records file, dates, table checksums and checks. Keep directory access restricted. Real backups use protected BACKUP_DIR outside the checkout plus encrypted off-device copies; actual copying, scheduling and failure monitoring remain pending.

Eventual Pi commands, after agreeing protected paths and separately authorizing the matching release:

```sh
node --env-file=.env.deploy scripts/backup.mjs
node --env-file=.env.deploy scripts/restore.mjs /protected/backups/<EXACT_BACKUP>.dump fleet_restore_<UNIQUE_SUFFIX>
```

Replace placeholders before execution. Never restore to `fleet`, development or an existing database. Follow the incident runbook before switching connections: check migration ledger, cleared sessions, representative identities/relationships and independently expected reports; authenticate over trusted HTTPS; verify new identifiers and reminder deduplication. Keep original database/storage intact. Workstation success does not prove native Pi, recovery from another device, certificate/key recovery, reboot or company acceptance.

## Repository layout compatibility — 20 October 2026

Recovery scripts remain in root `scripts/`; Compose, migration files and environment examples remain at the root. Continue invoking recovery from the root with the exact same project/env/volume/override settings. Only source and image/proxy assets moved; the backup format and recovery session-invalidation policy are unchanged. No database restore is needed to roll back a source-directory move. Use the private original-file snapshot and guarded rollback described in [docs/restructuring.md](docs/restructuring.md); do not reset data or select another volume.

## Current release recovery guard

Use the complete immutable production file list and matching release IDs/revision from [docs/environments.md](docs/environments.md). Keep old storage intact. A recovered database override must set the same explicit fleet_restore_* name for API and migrate and in RECOVERY_DATABASE; append it after the root/production files in COMPOSE_FILE. Run full production-check before application startup. Unknown applied migration names are rejected at preflight and by migration startup; an incompatible old image cannot be used as a casual rollback. No down migration, DROP or overwrite is automated. Use a compatible staged rollback artifact or a tested new-volume restore during a maintenance window. Release images/configuration/certificates and off-device decryption material are recovery inputs, separate from the dump.
