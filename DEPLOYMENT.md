# Private deployment preparation and release verification

These are preparation commands, not authorization to deploy. Nothing configures the company router, VPN, DNS, firewall or certificate accounts. Replace all example values after the network owner confirms them. Keep the existing development `.env` intact.

## Configuration and startup

Current production merges root compose.yaml with deploy/compose.production.yaml via the portable COMPOSE_FILE list in .env.deploy.example. It requires preloaded immutable images, matching release revision/architecture and an existing external DB_VOLUME_NAME. Do not merge development/integration definitions. Keep the existing project, secrets and volume identity. Full exact startup, release/upgrade/rollback and environment commands are maintained in [docs/environments.md](docs/environments.md). Main is currently unborn; a real identified release requires owner-authorized source versioning first. No deployment is performed here.

From the protected root checkout, after loading/verifying an approved image bundle and provisioning .env.deploy/certificates:

```sh
node --env-file=.env.deploy scripts/production-check.mjs --config-only
node --env-file=.env.deploy scripts/production-check.mjs --images-only
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 120 db
node --env-file=.env.deploy scripts/production-check.mjs
docker compose --env-file .env.deploy -p fleet up -d --no-build --wait --wait-timeout 180
```

First installation requires explicit creation of the approved external volume; never create a replacement/change its name during an upgrade. Configuration-only checks do not establish runtime success. Images-only checks happen before DB startup; full checks additionally reject ahead-of-image schemas. The API/migration entrypoint independently refuses unknown applied migrations. API/web remain non-root, read-only with dropped capabilities; only explicit Nginx HTTPS is published. Health/restart/migration gates and 10 MB × 3 log rotation remain. PostgreSQL remains 17; no data conversion or upload subsystem. The original named-volume identity and root path resolution are retained. Optional SSD bind overrides require PRODUCTION_STORAGE_PATH matching the protected mount; see recovery instructions.

Production certificate files remain CERT_DIR/fullchain.pem and privkey.pem, readable by Nginx UID/GID 101 only as needed (root:101, 640 on Linux). Keep secrets/certificates outside guest shares and Git, with private env files mode 600. Validate actual trust/expiry/renewal and routing; do not print rendered Compose config or inspect environment values. Compose administrators have root-equivalent access to container secrets.

## DNS, certificates, VPN and firewall checklist

- Internal DNS must resolve `<REAL_INTERNAL_HOSTNAME>` to `<PI_LAN_IP>`. VPN clients need that same DNS resolution and an authorized route to the application. Split DNS is suitable; an internal hostname alone does not provide access control.
- Use a certificate whose SAN matches the hostname and whose chain is trusted by every office computer and worker phone. A managed private CA works for internal names: distribute its root securely, protect CA signing keys separately, automate renewal and reload Nginx after replacement. Do not train users to bypass TLS warnings.
- Alternatively use a real domain you control and a public certificate issued with DNS-01 validation. This does not require public HTTP exposure or public application DNS. It requires restricted DNS API credentials, automated renewals and Nginx reloads; certificates appear in public certificate transparency logs. `.internal` example names cannot receive public certificates. Decide the real domain before choosing this route. See the [Let's Encrypt DNS-01 documentation](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge).
- After replacing certificate files, recreate web with `docker compose --env-file .env.deploy -p fleet up -d --force-recreate --no-deps web`; check trusted HTTPS from actual LAN/VPN devices and monitor expiry/renewal failures. A directory mount permits atomic file replacement. Keep private keys restricted to Nginx and the renewal operator.
- Firewall policy: allow TCP 443 to the specific Pi address only from approved LAN/VPN sources; no internet port forwarding. Do not allow 3000 or 5432. Permit administration separately only from an authorized management source. Do not expose Docker's daemon. Docker-published ports can bypass ordinary host firewall expectations: verify Docker-aware filtering and test from allowed AND denied networks, including IPv6. See [Docker firewall documentation](https://docs.docker.com/engine/network/packet-filtering-firewalls/). Loopback testing here cannot prove the company firewall.
- Restrict VPN clients to the app address/port and necessary DNS rather than the whole LAN; enforce with server-side routing/firewall policy, not client routes alone. VPN choice, device management, revocation and allowed users remain undecided. No VPN/router/firewall commands have been applied.
- Confirm time synchronization, correct dates, UPS/power-loss protection, endurance microSD health, free space, reboot behavior, backup alerts and recovery ownership before company use. Agree recovery point/time targets and test restoration periodically. Health checks do not automatically alert an operator.

## Historical Phase 4B Windows Docker rehearsal

This uses only project `fleet-phase4b-verify`, named volume `fleet_phase4b_verify_db`, loopback port 9443 and a two-day disposable certificate. It does not change hosts files or trust stores. The HTTPS test uses a private DNS lookup callback and trusts only that certificate; TLS verification stays enabled. Do not use these fixtures/certificates in company deployment.

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
New-Item -ItemType Directory -Force .local/phase4b/certs | Out-Null
node -e "const fs=require('fs'),c=require('crypto');if(!fs.existsSync('.local/phase4b/deploy.env'))fs.writeFileSync('.local/phase4b/deploy.env',['POSTGRES_PASSWORD='+c.randomBytes(24).toString('hex'),'SESSION_SECRET='+c.randomBytes(48).toString('hex'),'APP_ORIGIN=https://fleet.test:9443','FLEET_HOSTNAME=fleet.test','PRIVATE_BIND_IP=127.0.0.1','HTTPS_PORT=9443','CERT_DIR=./.local/phase4b/certs','DB_VOLUME_NAME=fleet_phase4b_verify_db','BACKUP_COMPOSE_PROJECT=fleet-phase4b-verify','BACKUP_COMPOSE_ENV_FILE=.local/phase4b/deploy.env','BACKUP_DIR=./.local/phase4b/backups','BACKUP_KEEP=2'].join('\n'))"
docker run --rm --user 0 --mount "type=bind,source=$($PWD.Path)\.local\phase4b\certs,target=/certs" --entrypoint openssl postgres:17-bookworm req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=fleet.test -addext subjectAltName=DNS:fleet.test -keyout /certs/privkey.pem -out /certs/fullchain.pem
docker run --rm --user 0 --mount "type=bind,source=$($PWD.Path)\.local\phase4b\certs,target=/certs" --entrypoint sh postgres:17-bookworm -c 'chown 101:101 /certs/privkey.pem /certs/fullchain.pem; chmod 640 /certs/privkey.pem /certs/fullchain.pem'
node --env-file=.local/phase4b/deploy.env scripts/deploy-check.mjs
docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify config --quiet
docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify build
docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify up -d --wait --wait-timeout 120
node --env-file=.local/phase4b/deploy.env scripts/verify-deployment.mjs --disposable
docker compose --env-file .local/phase4b/deploy.env -p fleet-phase4b-verify down
```

Use a fresh rehearsal volume on a new run, or retain its matching generated env file; **do not regenerate its password while reusing initialized PostgreSQL storage**. The test script is deliberately restricted to this named project/volume and known fixture accounts. It leaves its backups, certificate, recovery database and disposable volume for inspection; down removes only project containers/network, without deleting storage. If interrupted during restored-app testing, start again with the base Compose file to select the source `fleet` database. Never point this script at a company environment.

Separate ARM64 build commands (require a native ARM64 builder or already configured emulator):

```powershell
docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target api -t fleet-phase4b-arm64-api --load .
docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target web -t fleet-phase4b-arm64-web --load .
docker run --rm --platform linux/arm64 --entrypoint node fleet-phase4b-arm64-api -p process.arch
```

Even successful emulation does not verify native Pi behavior. Rehearse the full stack, HTTPS, restores, storage, reboot and actual phones on the Pi before authorization to go live.

## Current-release rehearsal (Phase 7A)

Use the current script rather than the historical Phase 4B fixture script. Requires an installed/running Linux Docker engine with Compose v2, Node 24 and repository npm dependencies. Run in a private operator-owned directory. It creates a fresh uniquely named project and labelled volume, random secrets, loopback-only `https://fleet.test:9443`, and a two-day certificate trusted only by its HTTPS client. Port 9443 must be free. No hosts file, trust store, production certificate, DNS/VPN/firewall or emulation settings are changed. A certificate helper sets permissions on only the two disposable certificate files; production API/web remain unprivileged.

```powershell
cd D:\GitHub\company-system\wee-chin-crane-system
docker version
docker compose version
docker buildx ls
# If installed Desktop is stopped: docker desktop start
# Use a fresh shell without COMPOSE_FILE, COMPOSE_PROJECT_NAME, DOCKER_DEFAULT_PLATFORM,
# DATABASE_URL, DB_VOLUME_NAME, BACKUP_MODE or BACKUP_DATABASE overrides.
node D:\nodejs\node_modules\npm\bin\npm-cli.js run verify:production
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
```

The script distinguishes Compose syntax, image build and runtime; checks fresh migrations/readiness, failed-migration dependency gating and fail-closed API startup; Nginx static assets, secure sessions, CSRF/Origin, role/guest rules; complete current workflows and persistence; reminder deduplication; production backup/restore, restored API/reports and sequence generation. Dates are relative to the captured Malaysian date in `result.json`. Independent completed expectations: 14,400 seconds, three sessions, four daily segments (one and three worker-hours). A separate running worker remains provisional and excluded.

Evidence is under printed ignored `.local/phase7a-<id>/`: build/startup/failure logs, image identities, table checksums/counts, fixture dates/results and a disposable dump/manifest. Windows ACL inheritance is removed **only on this new directory**, granting the current user and SYSTEM; Linux mode is 700 and backup files 600. Secrets/cookies are not printed. Finally it removes its containers/network, verifies its unique volume ownership label before exact removal, removes its image tags and disposable env/certificates, and preserves backup/evidence. No volume prune or `down -v` is used. The deliberately precreated labelled volume can produce Compose's "not created by Docker Compose" warning; ownership is verified separately. Failed attempts are not passes. If interrupted, inspect the exact manifest project/volume and ownership label before manual cleanup; never clean other resources or reuse initialized storage with a different password.

Separate ARM64 commands (existing native builder/emulator required; do not install privileged emulation during rehearsal):

```powershell
docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target api -t fleet-phase7a-arm64-api --load .
docker buildx build -f deploy/Dockerfile --platform linux/arm64 --target web -t fleet-phase7a-arm64-web --load .
docker image inspect fleet-phase7a-arm64-api --format '{{.Os}}/{{.Architecture}}'
docker run --rm --platform linux/arm64 --entrypoint node fleet-phase7a-arm64-api -p process.arch
docker run --rm --platform linux/arm64 --entrypoint nginx fleet-phase7a-arm64-web -v
# Remove only these verification tags when finished:
docker image rm fleet-phase7a-arm64-api fleet-phase7a-arm64-web
```

The prior `/bin/sh: exec format error` at `RUN npm ci` remains historical. Both stages naturally use the requested target platform; there is no hard-coded amd64 build stage. Failure to execute `/bin/sh` before npm runs points to unavailable/malfunctioning cross-architecture execution rather than dependency compilation. Phase 7A's existing emulator ran ARM64 Node, unchanged API/web Dockerfile targets built for linux/arm64, and Node/Nginx probes executed. No platform workaround or host/emulation change was needed. This is emulated build/probe evidence, **not an ARM64 full-stack or native Pi rehearsal**.

### Repeat current integration and production-layout verification

Use a clean shell and installed Docker/Node tooling; no existing PostgreSQL cluster is needed. Both tools generate isolated projects/volumes and preserve .env.

```powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
node D:\nodejs\node_modules\npm\bin\npm-cli.js run verify:production
```

The current production mode verifies the fully merged override, immutable images/platform/revision, external storage, schema-ahead preflight/startup rejection, HTTPS workflows and current backup restoration. Its revision value is a disposable fixture identity, not a Git release. Historical root-only verify-release remains available as source-build rehearsal. Detailed current evidence is in VERIFICATION.md.

## Phase 7B native Pi rehearsal — pending

Confirm authorized Pi access, 64-bit OS/architecture, Docker/Compose/Node versions, protected installation/storage paths and free space. Do not run on the company server without separate authorization. On an isolated Pi rehearsal with Node 24 dependencies already available:

```sh
uname -m
cat /etc/os-release
docker version
docker compose version
docker info --format '{{.Architecture}}'
node --version
df -h
# From the private checkout, in a clean shell without production overrides:
node scripts/verify-release.mjs --disposable
```

The script selects the native engine architecture; a confirmed ARM64 engine builds/runs ARM64 services. Loopback TLS does not prove phone trust or company networking. After agreeing `<REAL_INTERNAL_HOSTNAME>`, `<PI_LAN_IP>`, VPN routes/DNS, certificate approach and off-device destination, separately prepare `.env.deploy` and use the startup commands above. Remaining gates: actual LAN/VPN allowed/denied paths, trusted office/phone HTTPS and renewal, native resource/storage/reboot/power behavior, off-device restore, physical GPS/manual WhatsApp and [company acceptance](ACCEPTANCE.md). No production-readiness declaration is made.

## Repository layout compatibility — 20 October 2026

The image definition is now `deploy/Dockerfile` and its proxy assets are in `deploy/nginx/`. Root `compose.yaml` explicitly selects that Dockerfile with its original root build context. All Compose startup/recovery commands above remain root-relative. Do not cd into deploy/ for operations. Keep the same --env-file, -p project, DB_VOLUME_NAME, certificate/backup directories and any storage override. This source move does not migrate storage. Direct buildx examples above now include -f deploy/Dockerfile; historical verification command text describes the former layout. See [the move record](docs/restructuring.md).

### Optional browser regression checks

Run npm run verify:production -- --browser (use the documented Windows npm launcher). It uses an existing Chrome/Edge executable on this workstation; elsewhere set VERIFY_BROWSER_EXECUTABLE to the absolute existing Chromium executable path. It never installs a browser. The helper creates a new private profile within that run, binds debugging to loopback, maps only fleet.test inside that browser, pins only the disposable certificate public key, and removes its profile/process on completion. It does not change the system hosts file, trust store or TLS settings. Screenshots/results remain private under the run directory. Desktop 1440x1000 and emulated phone 390x844 cover lazy feature screens, admin/worker/guest navigation and denied geolocation with text retained; this is neither physical-phone GPS nor human acceptance.

The current restore rehearsal uses a second fresh project/network/volume and new database/session credentials, verifies a different PostgreSQL system identifier, and runs the same immutable images against the restored database. Both source/recovery resources are ownership-checked and removed. Backups remain restricted ignored fixture data, not company/off-device backups. See VERIFICATION.md for actual outcomes rather than assuming this procedure passed.
