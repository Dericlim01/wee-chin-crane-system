# Separated environments and private releases

Run commands from the repository root. This prepares deployment; it does not authorize company deployment. Existing PostgreSQL 17, React/Vite, Express, npm/lockfile and root Compose/recovery entrypoints are retained. There is no upload subsystem or shared-core dependency.

## Environment and storage map

| Environment | Project / network | Database / account | Persistence and exposure |
| --- | --- | --- | --- |
| Existing development | Existing project/host settings, unchanged | Existing `.env`, unchanged | `compose.dev.yaml` and its original project-scoped `fleet_dev_db` volume are retained. Do not change project names or switch to a new volume as a casual upgrade. |
| New separated development | `fleet-development` / `fleet-development_default` | `fleet_development` / `fleet_development`, development-only password | Explicit `DEV_DB_VOLUME_NAME=fleet_development_db`; PostgreSQL loopback `127.0.0.1:55433`. Host Vite loopback 5173, API loopback 3000 in development. |
| Integration | Generated `fleet-test-<32 hex>` / its private default network | Generated `fleet_integration_<id>_test` / `fleet_integration_<id>`, fresh random password | Unique labelled `fleet_integration_<id>_db`; **no published ports**, source mounts, production credentials or reused targets. Removed only after ownership checks. |
| Production | Existing explicit project, documented `fleet` / `fleet_default` | Existing `fleet` / `fleet`, production-only password | Existing `DB_VOLUME_NAME` (template example `fleet_production_db`) is an **external** volume. Only Nginx publishes `<APPROVED_PI_LAN_IP>:443`; API 3000 and DB 5432 are container-network-only. |

Each project has its own Docker network. Development and integration definitions are standalone; **never merge either into production**. Production merges root `compose.yaml` with `deploy/compose.production.yaml`. The override removes all build definitions using Compose `!reset`, requires immutable images and disallows automatic pulls. Compose v2.24.4+ is required. Source-built root Compose remains available for isolated rehearsals.

The root Compose location, database mount `/var/lib/postgresql/data`, migrations, certificates target, service names and existing production volume identity remain unchanged. Relative override paths resolve from the first/root Compose file, not deploy/. The first production files must remain `compose.yaml|deploy/compose.production.yaml`; optional protected local storage/recovery overrides come after them. `COMPOSE_PATH_SEPARATOR=|` makes the file list portable across Linux and Windows. Never print rendered secret-bearing `compose config`; use `config --quiet` or the in-memory preflight validator.

## Development commands

Existing developers keep their real `.env`, database and prior storage. No environment file is overwritten by the tooling. For a deliberately **new** development environment only, copy `.env.example` to a missing `.env`, provision a fresh development-only password/session secret with a password manager, and edit the matching password in DATABASE_URL. Do not reuse company credentials.

```powershell
Set-Location 'D:\GitHub\company-system\wee-chin-crane-system'
# New setup only, after confirming .env does not already exist:
Copy-Item .env.example .env
# Edit private .env, then:
docker compose --env-file .env -p fleet-development -f deploy/compose.development.yaml config --quiet
docker compose --env-file .env -p fleet-development -f deploy/compose.development.yaml up -d --wait
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
# Initial installation only, interactive hidden password:
node D:\nodejs\node_modules\npm\bin\npm-cli.js run admin:create
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
```

Use `http://localhost:5173`, matching APP_ORIGIN. Host development startup now binds the API to loopback; production inside Docker still listens on container interfaces. This deliberate exposure change does not alter API/business contracts. `npm run build` and `npm start` retain `dist/client` and `dist/server`; compiled local startup also requires the development database and prior migrations. On hosts with a working npm launcher use ordinary npm commands.

The legacy `compose.dev.yaml` is unchanged. Before any intentional conversion, record the actual old project, volume name/mount, database and credentials; back up and verify restoration, then explicitly choose whether to retain that database or create a separate empty development environment. Do not assume a new project name migrates data. No such conversion was performed here.

## Isolated integration commands

Requires installed/running Linux Docker Engine/Compose, Node 24 and repository npm dependencies. Use a clean shell without DATABASE_URL, TEST_DATABASE_URL, PG*, COMPOSE_FILE/COMPOSE_PROJECT_NAME, DB_VOLUME_NAME, BACKUP_MODE/BACKUP_DATABASE or platform overrides.

```powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
# Independent non-database guard checks:
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:environment-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
```

The runner accepts no URL/project/database/volume arguments. It generates all identities and credentials, builds the integration target, starts only its isolated PostgreSQL, obtains `pg_control_system()`'s unique cluster ID, and passes that attestation to the test container. `npm test` now fails closed unless its exact run ID/database/account/private-host URL and cluster identifier match. A `_test` suffix alone is insufficient. Old ad-hoc test URLs in historical phase notes are no longer accepted by `npm test`; do not bypass the guard with a raw tsx command against existing data.

Application tests may truncate fixtures and create suite-owned upgrade databases **only in that disposable cluster**. Recovery, release/environment guards and the full type/production build run in separate unprivileged test containers. Tests have no Docker socket, privileged mode or host source/data mount. Their temporary build output is disposable. Logs/results live under an ignored operator-owned `.local/integration-<id>/`; Windows ACLs are restricted only on that new directory, Linux mode 700. Application logs relay only numeric test summaries, not authentication-sensitive assertion bodies; configured secrets are redacted from other tool logs and the temporary env file is removed. Debug a failed case only in a fresh disposable fixture with sanitized diagnostics. Cleanup stops only its project, verifies the volume's run label before exact removal, and removes only its unique image tag. No prune, broad volume deletion or development reset.

If interrupted, inspect the exact result/project/volume and `fleet.integration` label before completing that run's cleanup. A failed cleanup is a failed run. Do not repoint the runner at an existing database. Docker-unavailable checks remain pending; the runner never falls back to development data.

## Production secrets, images and startup (future operator actions)

Use 64-bit Linux on the Pi, protected operator-owned installation/configuration paths outside guest-writable shares. Provision a **separate** private `.env.deploy` from `.env.deploy.example`, mode 600 on Linux. Existing `.env.deploy` must be edited carefully, not replaced. Keep its existing password/secret values, DB_VOLUME_NAME and BACKUP_COMPOSE_PROJECT; template values are examples, not storage migration instructions. Changing POSTGRES_PASSWORD in an env file alone does not rotate a role in an initialized volume; use a separately reviewed rotation plan.

Required inputs: approved private bind IP, real hostname/exact HTTPS origin/port, production database/session secrets, protected absolute CERT_DIR/BACKUP_DIR, stable volume/project, immutable API/web/PostgreSQL references, `PRODUCTION_PLATFORM=linux/arm64` and a reviewed full RELEASE_REVISION. Certificate files are `fullchain.pem` and `privkey.pem`, readable only by the operator and Nginx UID/GID 101. Follow [DEPLOYMENT.md](../DEPLOYMENT.md) for certificate ownership and trust requirements. `.env*`, certificates, dumps and `.local` remain ignored; only templates belong in Git. Docker administrators can inspect container environments and must be trusted.

Immutable references are local content-addressed image IDs (`sha256:<64 hex>`) after verified save/load, or preloaded `repository@sha256:<manifest digest>` references. Floating tags, including revision-looking tags, are rejected by production preflight. API/web images must carry the expected `org.opencontainers.image.revision` and match the native engine architecture. PostgreSQL must remain major 17. No image is published by these tools.

```sh
cd /srv/fleet/app  # agreed protected path, not a share
# Load an approved checksummed release bundle; verify SHA256SUMS first.
docker load --input /protected/releases/<RELEASE>/images.tar
# Provision/edit .env.deploy and trusted certificate files securely.
# First installation ONLY: explicitly create the approved volume if absent.
# Never change an existing volume name or create a replacement as an upgrade step.
docker volume create --label fleet.environment=production <EXACT_APPROVED_DB_VOLUME_NAME>
node --env-file=.env.deploy scripts/production-check.mjs --config-only
node --env-file=.env.deploy scripts/production-check.mjs --images-only
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 120 db
node --env-file=.env.deploy scripts/production-check.mjs
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180
docker compose --env-file .env.deploy -p fleet ps
# New installation only:
docker compose --env-file .env.deploy -p fleet exec api node dist/server/create-admin.js
```

Use the actual unchanged project instead of fleet if one was previously established. External-volume selection prevents silent creation of an empty replacement database. `--config-only` validates the complete merge without claiming image/runtime checks. `--images-only` checks native platform, immutable local image metadata, PostgreSQL major and existing storage **before PostgreSQL starts**. Full preflight also reads the running database migration ledger and refuses any migration absent from the selected image. The API migration/startup path independently rejects unknown migrations, even if preflight was skipped. It allows known older ledgers with pending forward migrations. No down migration is implemented.

DB health gates the one-shot migration job; successful migrations gate API, and API health gates Nginx. API restart also checks/applies migrations before listening. Failed migrations never serve the API. Nginx serves built Vite assets with same-origin `/api`; exact Origin/CSRF, Secure/HttpOnly/SameSite cookies and one-proxy trust remain unchanged. API/web use non-root users, read-only filesystems and dropped capabilities; database entrypoint initializes ownership then runs as postgres. Long-lived services restart unless stopped and logs rotate at 10 MB × 3. Health checks do not notify an operator; monitor free space, WAL, restart/backup failures and microSD wear.

## Release, upgrade and rollback

The reviewed initial source baseline is `b847cab88fb04f52a9f706524ad0225b42c4e841` (107 files, committed 21 October 2026). Select and verify an explicitly approved candidate before building release artifacts; a source commit or passing CI alone does not authorize deployment. Disposable verification revision labels remain fixture identities, not release tags.

After a clean reviewed commit exists, build on a controlled builder with working ARM64 support (or natively on the Pi), never by rebuilding during live startup:

```sh
REVISION=$(git rev-parse --verify HEAD) || exit 1
test -z "$(git status --porcelain)" || exit 1
# RELEASE_DIR is a new protected operator-owned artifact directory outside Git.
docker buildx build --platform linux/arm64 -f deploy/Dockerfile --target api \
  --build-arg RELEASE_REVISION="$REVISION" --metadata-file "$RELEASE_DIR/api-build.json" \
  -t "fleet-api:$REVISION" --load .
docker buildx build --platform linux/arm64 -f deploy/Dockerfile --target web \
  --build-arg RELEASE_REVISION="$REVISION" --metadata-file "$RELEASE_DIR/web-build.json" \
  -t "fleet-web:$REVISION" --load .
# Provision PostgreSQL 17 for the same architecture under the approved release process.
# Resolve and record all immutable IDs, then use IDs rather than tags for deployment:
docker image inspect "fleet-api:$REVISION" --format '{{.Id}} {{.Architecture}}'
docker image inspect "fleet-web:$REVISION" --format '{{.Id}} {{.Architecture}}'
docker image inspect postgres:17-bookworm --format '{{.Id}} {{.Architecture}}'
docker save --output "$RELEASE_DIR/images.tar" <API_IMAGE_ID> <WEB_IMAGE_ID> <POSTGRES17_IMAGE_ID>
sha256sum package-lock.json migrations/*.sql > "$RELEASE_DIR/schema-inputs.sha256"
sha256sum "$RELEASE_DIR/images.tar" > "$RELEASE_DIR/images.tar.sha256"
```

Record release revision, target OS/architecture, API/web/DB image IDs and available registry digests, Node/PostgreSQL versions, build metadata/base digests, lockfile hash, ordered migration filenames/checksums, tested schema compatibility and test/restore evidence in the release manifest. Keep a copy with the protected release bundle. Build base tags may advance; rebuilding the same source is not a substitute for restoring the recorded exact artifacts. Future shared-core adoption requires an actual released version and lockfile pin; none exists today. No registry accounts or image push are configured.

Upgrade procedure: verify the new bundle and native architecture; review every migration and old/new compatibility; rehearse against an isolated restored backup; record current images/ledger/volume; stop web/API writes; take and validate a final logical backup plus off-device copy; run image-only then full preflight with the new release; start the stack with migration gates; check trusted HTTPS login and representative records/reports before reopening access. Never edit applied SQL. Prefer staged expand/contract changes and prepare a tested rollback artifact that recognizes all applied migrations.

Application rollback is permitted only when the selected artifact recognizes the ledger and is explicitly tested for its current schema. Stop writes, select the recorded compatible API/web IDs and revision, keep the database/volume, run full preflight, then recreate services. Do not blindly select an old tag or downgrade PostgreSQL. Unknown ledger entries are blocked at both preflight and startup. Ledger recognition checks filenames; it does not prove semantic compatibility, so immutable SQL checksums and staged compatibility review remain mandatory. If incompatible, keep services stopped: use a maintenance window, preserve original storage, restore a verified matching backup into a **new** protected recovery volume/database, select the matching release and verify data before cutover. Agree acceptable lost writes with the owner. Never auto-run down migrations, overwrite a database, or delete the original volume.

## Source approval and main/int/prod promotion

These names describe an operator-reviewed process, not branch/protection settings configured here. Main contains the reviewed baseline; no int/prod branch or release tag is created by this work. The proposed verification workflow covers PRs and pushes to main/int/prod after owner review and publication, with its first hosted run pending. Inspect actual refs and owner policy before promoting candidates. Earlier source fingerprints and fixture image labels are not release tags.

1. Start from the reviewed committed baseline and review subsequent commits. Keep unfinished work on feature branches. main should contain reviewed releasable changes; an optional int branch/environment may combine candidates for integration only, using integration credentials/storage. Neither a green local test nor an int merge authorizes production.
2. Select an explicit clean release candidate from approved main/reviewed feature commits, including required dependencies and ordered migrations. Do not merge the whole integration branch to promote one feature. If int contains unfinished work, create a candidate from a known approved base and apply only reviewed self-contained commits; rerun the entire candidate verification. This is an operator process, not an existing feature-flag system. Uncommitted work is not part of a release candidate; review and version each selected change before promotion.
3. Record the exact candidate commit and tree, require a clean working tree and lockfile, review schema/backward compatibility, run isolated tests/types/build/production/restore checks and record any remaining architecture/company gates. Audit source scope; do not select individual image layers or deploy a mixed source tree.
4. Only after required reviews/acceptance, create an approved immutable release tag/manifest and exact API/web/PostgreSQL image references. Build once for the target architecture; promote the checksummed same bundle through acceptance and eventual production, with distinct environment secrets/storage. An optional prod ref records the exact approved release; do not merge unrelated main/int changes or rebuild a floating tag during promotion.
5. Record operator, revision/tag, artifact checksums, image IDs/digests, migration names/checksums, test/restore evidence, approvals, deployed volume/project and rollback compatibility. The workflow adds verification only; branch protection, review requirements, hosted execution and registry access remain owner decisions and are not configured here. No current production-ready release exists.

## Backup, recovery inputs and storage migration

Existing Node tools remain: `node --env-file=.env.deploy scripts/backup.mjs`, and `node --env-file=.env.deploy scripts/restore.mjs /protected/<EXACT>.dump fleet_restore_<unique>`. The env template's portable COMPOSE_FILE list makes backup/restore use the same merged production project. PostgreSQL 17 tools execute inside that DB container; passwords are not command arguments. Dumps are timestamped custom archives with size/SHA-256/readability verification, nonzero failures, directory locking and configurable bounded BACKUP_KEEP retention of only valid tool-owned dump/manifest pairs. Restore creates a new named database, refuses existing targets and clears restored sessions/login-attempt state. Users must sign in again. See [RECOVERY.md](../RECOVERY.md).

Recovery inputs: verified dump **and** manifest; separately protected `.env.deploy`/secrets, certificate/key/CA and renewal credentials; Compose/storage/recovery overrides; exact release images/manifest/lockfile/migration checksums; Docker/Node/PostgreSQL tooling and architecture; operator access, DNS/VPN/firewall/trust procedures and an off-device decryption key. There are no application uploads to recover. A database dump does not contain cluster roles/passwords or certificates.

Schedule backups later as the dedicated operator, rotate host status logs, monitor exit status and latest successful backup/copy age. Copy encrypted verified dump+manifest and recovery material to `<APPROVED_OFF_DEVICE_DESTINATION>` with independent retention and tested decryption/restore. A backup on the same microSD is insufficient. No scheduler, destination or account is configured here.

For incident testing, use a separate project/volume and disposable trusted certificate. If an authorized recovery override selects a restored database, put its unique `fleet_restore_*` name in RECOVERY_DATABASE and in DATABASE_URL for both migrate/API; append the protected override to COMPOSE_FILE and rerun full preflight. Do not switch a running company API for a casual rehearsal.

MicroSD → SSD: stop writes; take/verify a final backup; prepare a protected mounted filesystem with adequate space; restore/migrate Docker persistent storage deliberately, retaining the same named-volume identity or an explicitly reviewed storage override; verify ownership, permissions, mount availability and startup; verify representative records/history/read states/reports and reboot; retain the original storage intact until accepted. An explicit DB bind override requires PRODUCTION_STORAGE_PATH to match its protected absolute path. Preflight validates the explicit storage path mapping, not the physical mount device: the operator must verify the actual mount/UUID and ownership before starting PostgreSQL. Never use a guest-writable share or silently fall back to an absent SSD mount. See RECOVERY for the full sequence.

## Private networking and outstanding decisions

Internal DNS must resolve `<REAL_HOSTNAME>` to `<PI_LAN_IP>`. VPN clients require both that DNS and authorized access to the app address/443; restrict them to the app and necessary DNS rather than the whole LAN. No public port-forwarding, public app DNS or database/API host ports. Validate Docker-aware firewall rules from allowed **and denied** LAN/VPN sources, including IPv6; published Docker ports may bypass ordinary host firewall assumptions.

Choose a trusted office/phone certificate: a managed private CA with secure root distribution/renewal, or DNS-01 validation for an owned real domain with least-privilege DNS credentials. DNS-01 needs no public HTTP app exposure; public certificates disclose names through transparency logs. Test renewal/reload and actual phone trust; never teach TLS bypass. See DEPLOYMENT for proxy/trust/firewall details.

Still required: real Pi OS/64-bit architecture, approved protected storage/mounts and capacity, actual hostname/LAN IP, VPN/DNS/app-only routing, certificate approach/renewal owner, backup destination/retention/monitoring/recovery targets, native ARM64 full-stack/restore/reboot/power tests, physical-phone GPS/manual WhatsApp and human acceptance. Workstation builds/emulation do not establish native Pi or company readiness. Runtime/migration DB-role separation remains an explicit audit proposal, not silently changed here.

Historical note: the next two verification sections record 20 October 2026, before the initial commit. Their unborn-main statements describe that earlier state; see [clean-checkout and GitHub Actions](#clean-checkout-and-github-actions) for current source and CI status.

## Verification of this configuration

On 20 October 2026 the isolated integration runner passed 165 application tests, 3 recovery guards, 2 release guards, 12 environment guards, type checks and production build. The production-layout rehearsal passed Linux amd64 image/startup/security/persistence checks and exact 31-table restoration with independently expected reports/CSV. Separate development runtime confirmed a loopback-only API. ARM64 API/web image builds and limited emulated dependency/Nginx probes passed; the historical exec-format failure is retained, and full ARM64/native Pi checks remain pending. [VERIFICATION.md](../VERIFICATION.md) records exact evidence and limits.

Repeat current configuration checks from a clean shell (the production rehearsal needs free loopback port 9443 and Docker):

~~~powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
node D:\nodejs\node_modules\npm\bin\npm-cli.js run verify:production
~~~

The integration runner creates and cleans its own project/data. The production rehearsal uses separate source and recovery projects/volumes/credentials and verifies their PostgreSQL cluster identifiers differ. Restricted ignored fixture evidence/backups remain under its .local directory; do not treat fixture certificates, credentials or revision labels as company release inputs. The source branch remains unborn main with no HEAD and an empty index; no commit, push, image publication or deployment was performed. The actual workstation repository path is D:\GitHub\company-system\wee-chin-crane-system; the former D:\GitHub\wee-chin-crane-system path does not exist.

## Final regression and next authorized step

Current-tree verification on 20 October 2026 passed 165 application tests plus 18 tooling guards, types/build, current amd64 production HTTPS/persistence/failure gates and exact 31-table restoration into a second project/volume/cluster with fresh credentials. Optional existing-Chromium desktop/phone-sized checks captured 36 screenshots and GPS-denial text preservation. A pre-existing cramped/clipped phone action/heading layout concern remains documented; these checks do not establish physical-phone or human acceptance. See the final section of [VERIFICATION.md](../VERIFICATION.md) for exact evidence, introduced documentation correction, separate existing findings and cleanup.

Repeat with the existing browser (optional): npm run verify:production -- --browser, or the Windows launcher equivalent already documented. Source/SQL/config/dependency contracts remain unchanged. Ready for owner review, secret-free baseline/versioning and a separately authorized native-Pi rehearsal; not a production-ready release. Main remains unborn and all company/network/off-device/phone/human gates remain pending. No commit, publication or deployment was performed.

## Clean-checkout and GitHub Actions

The initial committed baseline is b847cab88fb04f52a9f706524ad0225b42c4e841. Unlike the earlier prospective-source copy, the 21 October 2026 check used a real local Git clone of that commit. No project remote was contacted. The clone contained exactly its 107 tracked files; all bytes, including eleven migrations and the LF Nginx shell helper, matched the approved commit. No real .env, .local snapshots, prior node_modules, dist, certificates, database data or backups were copied.

To repeat locally, start from the reviewed main revision in a new shell without database, PostgreSQL, Compose, backup or platform overrides. Do not unset settings in an existing operator shell and accidentally reuse it for production. Docker Engine must be running Linux containers with Compose v2.24.4+; Node 24 and npm must already be installed. Internet access to the public npm registry and public base images is required; company connectivity and private registry credentials are not required. The existing native esbuild install hook runs normally during npm ci; the locked platform-specific packages support the tested Windows/x64 and Linux/amd64 builds.

PowerShell, from the existing local source root:

~~~powershell
$source = (Get-Location).Path
$revision = git rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0) { throw 'No committed source revision' }
$verificationRoot = Join-Path ([IO.Path]::GetTempPath()) ('fleet-clean-checkout-' + [guid]::NewGuid())
$checkout = Join-Path $verificationRoot 'source'
New-Item -ItemType Directory -Path $verificationRoot | Out-Null
git clone --no-hardlinks --single-branch --branch main -- $source $checkout
if ($LASTEXITCODE -ne 0) { throw 'Local clone failed' }
if ((git -C $checkout rev-parse HEAD) -ne $revision) { throw 'Selected main revision differs; stop' }
Set-Location $checkout
# Never copy .env or existing dependencies/storage into this checkout.
# Empty, new npm config/cache paths prevent private npm settings being required.
$env:NPM_CONFIG_USERCONFIG = Join-Path $verificationRoot 'npm-user-empty.conf'
$env:NPM_CONFIG_GLOBALCONFIG = Join-Path $verificationRoot 'npm-global-empty.conf'
$env:NPM_CONFIG_CACHE = Join-Path $verificationRoot 'npm-cache'
New-Item -ItemType File -Path $env:NPM_CONFIG_USERCONFIG,$env:NPM_CONFIG_GLOBALCONFIG | Out-Null
~~~

On Linux the equivalent local-only clone is git clone --no-hardlinks --single-branch --branch main -- /absolute/local/source /new/disposable/path/source. Verify the selected commit before running checks. On either platform, run the following from the new clone, stopping at the first nonzero exit:

~~~sh
npm ci
npm run build
npm run test:environment-tools
npm run test:recovery
npm run test:release-tools
npm run test:integration -- --disposable
git diff --quiet -- migrations package.json package-lock.json
git status --porcelain
~~~

On this Windows workstation use node D:\nodejs\node_modules\npm\bin\npm-cli.js in place of npm. No Windows path is used by CI or application scripts. The build includes frontend/backend/test type checks. The standalone guard suites contain 12 environment, 3 recovery and 3 release tests; the integration command repeats those guards, runs 165 application tests against its fresh attested PostgreSQL 17 cluster, and runs the Linux types/build. These repeated guards are not additional distinct tests. The clean clone must finish with no tracked/untracked changes; generated dist/node_modules/.local are ignored.

The verification on 21 October used fresh empty private npm user/global config files and a new cache, with ordinary TLS and NPM_CONFIG_AUDIT=false/NPM_CONFIG_FUND=false. No advisory or lint pass is claimed. Protect the new scratch/evidence directories (Windows owner/SYSTEM ACLs, Linux mode 700) before storing integration logs. After verifying result.json reports passed/cleaned/imageCleaned=true, return to the original source and remove only the exact owned scratch directory. Inspect an interrupted run's exact project and volume label before completing cleanup; never use broad prune or volume cleanup. No development or production target can be selected through the integration runner.

### Automatic CI

[.github/workflows/verify.yml](../.github/workflows/verify.yml) defines one 35-minute-bounded verification job on GitHub-hosted ubuntu-24.04, triggered by pull requests (all target branches) and pushes to main, int and prod. PRs use the normal pull_request merge context, never pull_request_target. Superseded runs on the same workflow/ref may be cancelled; the runner VM is disposable, and no production resource is reachable through configured secrets or mounts. No branch, protection or remote setting is created by this file.

The job installs Node 24, runs npm ci, the build/types, all three tooling commands and the same disposable integration command above, then checks migration/package/lock inputs remain unchanged. It uses Docker Compose rather than a GitHub PostgreSQL service so the existing unique private-host URL, generated credentials and pg_control_system attestation safeguards remain intact. Database ports are not published; no arbitrary TEST_DATABASE_URL is accepted. Its test containers are unprivileged, have no Docker socket/source mounts and use only their fresh cluster. Docker access is limited to the hosted runner's disposable engine.

Repository permissions are contents: read; checkout does not persist credentials. There are no production secrets, private .env inputs, environment approvals, artifact/cache uploads, image publication or deployment steps. Automatic npm caching is explicitly disabled. Test failure bodies that might contain session/CSRF values remain suppressed by the existing application runner; .local evidence is not uploaded. A forced job termination may interrupt runner-level cleanup, so hosted VM disposal is the final isolation boundary. Local invocations still require successful owned-resource cleanup.

Action pins were checked against the official release pages on 21 October 2026: [checkout v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1), commit 3d3c42e5aac5ba805825da76410c181273ba90b1, and [setup-node v7.1.0](https://github.com/actions/setup-node/releases/tag/v7.1.0), commit 949feb2413d6458794dcd2491c4babbbce0c15c1. Both action definitions use Node 24. Review future pin changes against their releases; do not substitute floating tags. Application dependency declarations and package-lock.json are unchanged. Ubuntu runner image, Node 24 patch version and source-built Docker base tags can advance; this CI is not bit-for-bit release-artifact reproducibility.

The workflow and its local verification require repository review. Its first hosted GitHub run remains pending until separately authorized publication; a local commit, passing commands and syntax inspection do not establish a hosted pass or configured branch protection.

### Separate release gates

Full production API/Nginx HTTPS, session/proxy/CSRF checks, persistence/failure gates, complete database backup/independent restoration and report totals remain an operator-run local release gate: npm run verify:production. Optional existing-browser desktop/phone checks use npm run verify:production -- --browser. They are not automatic or workflow_dispatch jobs in this CI; use a fresh disposable target and retain restricted evidence according to [DEPLOYMENT.md](../DEPLOYMENT.md) and [RECOVERY.md](../RECOVERY.md). The 3 recovery tooling tests alone do not prove a restored current release. Repeat the full gate for each selected release candidate.

No lint framework/command exists. Full native ARM64/Pi, company LAN/VPN/DNS/firewall access, certificate trust/renewal, reboot/power/storage behavior, off-device recovery, physical-phone GPS/manual WhatsApp and staff acceptance remain pending. Preserve the historical ARM64 exec-format failure and later emulated evidence; no ARM64 or production/restore/browser run is newly credited by this clean-checkout/CI task.

The next proposed UI scope is the separately documented phone My assignments action-row clipping and My report heading clipping: reproduce with fixture data at phone widths and on an actual phone, adjust wrapping/viewport layout without changing business contracts, and rerun the affected worker/permission/form workflows and desktop regressions. No phone-layout change or Pi work is included here.
