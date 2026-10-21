# Incremental repository restructuring — 20 October 2026

## Baseline and scope

Repository: D:\GitHub\company-system\wee-chin-crane-system. Branch main is unborn (no HEAD); git ls-files is empty. All 89 initial non-ignored files, including the audit, are existing untracked owner files. No staging, commit, branch alteration, reset, push or deployment is authorized. The 88-file application fingerprint matches the 19 October audit exactly. Docker engine availability has changed: it is running today. No applicable AGENTS.md or CI was found.

Private original-file snapshot and SHA-256 manifest: .local/restructure-184598c0-fa98-4325-9d58-43e6ac229a7b/original and manifest.json. These are ignored, restricted to the current user and SYSTEM, and contain no real environment file. A hash-only environment check protects .env. This snapshot substitutes for a Git rollback baseline in this unborn checkout; do not use git reset/clean. The audit remains a dated account of the original structure; its links will point to the corresponding relocated source.

## Exact move map and consumers

| Group | Every moved file | Required consumer changes | Preserved contract |
| --- | --- | --- | --- |
| 1 frontend | src/** → frontend/src/** (all 17 files); index.html → frontend/index.html; vite.config.ts → frontend/vite.config.ts | package build config path; dev launcher Vite config; Vite root/output; root TS includes; tests/reports and vehicles imports; Docker COPY; documentation/source links | Same React entry/imports, /api proxy, dev host/port, root env loading/cache and dist/client output |
| 2 backend | server/** → backend/src/** (all 19 files) | package migrate/admin CLI paths; dev launcher; root TS include and backend rootDir/include; all ten integration-suite imports; Docker COPY; documentation/source links | NodeNext relative .js imports; dist/server; root migration discovery; auth/permissions/locks/data model |
| 3 deployment assets | Dockerfile → deploy/Dockerfile; nginx/** → deploy/nginx/** (3 files) | Three root Compose build.dockerfile references; Docker COPY nginx paths; direct buildx examples; documentation/source links | Root build context, root Compose/env/operator CWD, same services/project/network, DB_VOLUME_NAME, ports, volume and certificate mounts |

File counts are checked against the snapshot before each group; the final manifest enumerates individual paths. Keep the single root npm package and byte-identical lockfile. Keep root package/TypeScript configuration, scripts, tests, SQL migrations, Compose files, environment examples and operational Markdown. Their existing boundaries are useful; moving them adds path risk without material benefit. docs/ holds the audit and this move record. No new workspace, CI policy, dependencies, schema or business-code refactoring.

## Deployment path safety

Compose remains at the root and is invoked from the root. Its relative build context remains '.', now explicitly selecting deploy/Dockerfile. The implicit/default project name is unchanged because neither Compose nor the repository directory moves. Documented production operations continue using explicit '-p fleet'; rehearsals use unique names. Production volume identity remains the required DB_VOLUME_NAME, independent of source directory. compose.dev.yaml and its project-scoped fleet_dev_db are unchanged. No database/certificate/env files or persistent directories move. CERT_DIR, BACKUP_DIR, COMPOSE_FILE, --env-file and recovery default paths retain their original resolution. SQL filenames/content and runtime /app/migrations stay unchanged. No real rendered Compose settings are printed.

## Verification plan

Run the existing npm test, test:recovery, test:release-tools and build scripts for the baseline and after backend/test-import moves. After the frontend-only group, run build (including all source/test type checks) and a loopback Vite smoke check; after deployment moves, run tool guards/build plus the full isolated production rehearsal. Tests truncate fixtures: use only a private copied application/dependencies and new SCRAM-protected PostgreSQL 17 cluster, never existing development data. No real .env is copied. Production build includes frontend/backend/test type checking. Check JS syntax and both Compose files with empty temporary env plus dummy inputs, config --quiet. No lint command or CI exists.

After deployment moves, run the inspected existing verify-release.mjs --disposable against a unique Compose project, labelled disposable volume, private certificate and loopback HTTPS. Its cleanup is limited to its newly created resources after ownership checks; no prune or development-volume cleanup. It preserves a restricted disposable backup/evidence. Compare sanitized Compose build/mount/port/project data before/after without exposing environments. Verify final source bytes using the exact move map and expected configuration/path substitutions; preserve lockfile, SQL, Nginx and all application-source bytes. Record actual results below before completion.

## File-by-file move inventory

| Original | Current |
| --- | --- |
| Dockerfile | deploy/Dockerfile |
| index.html | frontend/index.html |
| nginx/05-create-template-dir.sh | deploy/nginx/05-create-template-dir.sh |
| nginx/default.conf | deploy/nginx/default.conf |
| nginx/nginx.conf | deploy/nginx/nginx.conf |
| server/access.ts | backend/src/access.ts |
| server/app.ts | backend/src/app.ts |
| server/breakdowns.ts | backend/src/breakdowns.ts |
| server/config.ts | backend/src/config.ts |
| server/create-admin.ts | backend/src/create-admin.ts |
| server/db.ts | backend/src/db.ts |
| server/document-dates.ts | backend/src/document-dates.ts |
| server/documents.ts | backend/src/documents.ts |
| server/index.ts | backend/src/index.ts |
| server/jobs.ts | backend/src/jobs.ts |
| server/maintenance.ts | backend/src/maintenance.ts |
| server/migrate.ts | backend/src/migrate.ts |
| server/reminders.ts | backend/src/reminders.ts |
| server/repairs.ts | backend/src/repairs.ts |
| server/reports.ts | backend/src/reports.ts |
| server/start.ts | backend/src/start.ts |
| server/validation.ts | backend/src/validation.ts |
| server/vehicles.ts | backend/src/vehicles.ts |
| server/work.ts | backend/src/work.ts |
| src/Breakdowns.tsx | frontend/src/Breakdowns.tsx |
| src/Documents.tsx | frontend/src/Documents.tsx |
| src/Jobs.tsx | frontend/src/Jobs.tsx |
| src/Maintenance.tsx | frontend/src/Maintenance.tsx |
| src/Reminders.tsx | frontend/src/Reminders.tsx |
| src/Repairs.tsx | frontend/src/Repairs.tsx |
| src/Reports.tsx | frontend/src/Reports.tsx |
| src/Vehicles.tsx | frontend/src/Vehicles.tsx |
| src/Work.tsx | frontend/src/Work.tsx |
| src/api.ts | frontend/src/api.ts |
| src/documents.css | frontend/src/documents.css |
| src/main.tsx | frontend/src/main.tsx |
| src/maintenance.css | frontend/src/maintenance.css |
| src/reminders.css | frontend/src/reminders.css |
| src/report-duration.ts | frontend/src/report-duration.ts |
| src/style.css | frontend/src/style.css |
| src/vehicles.css | frontend/src/vehicles.css |
| vite.config.ts | frontend/vite.config.ts |

## Startup and repeat checks

Run from D:\GitHub\company-system\wee-chin-crane-system on this workstation. The working npm launcher is `node D:\nodejs\node_modules\npm\bin\npm-cli.js`. Standard npm commands remain valid on hosts with a working launcher.

```powershell
Set-Location 'D:\GitHub\company-system\wee-chin-crane-system'
node D:\nodejs\node_modules\npm\bin\npm-cli.js run migrate
node D:\nodejs\node_modules\npm\bin\npm-cli.js run dev
# Alternative compiled startup (after migrations):
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
node D:\nodejs\node_modules\npm\bin\npm-cli.js start
# Existing database must be a separately created, disposable _test database:
node D:\nodejs\node_modules\npm\bin\npm-cli.js test
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
# Fresh isolated production rehearsal; requires Docker and free loopback port 9443:
node scripts/verify-release.mjs --disposable
```

Do not run tests until TEST_DATABASE_URL has been set to a proven disposable database (suffix alone is insufficient). See DEPLOYMENT.md for the existing fresh-database procedure. Migration/admin/dev commands retain root .env behavior. Only use admin:create for initial setup, interactively; no default credentials. Production Compose commands in DEPLOYMENT.md are unchanged. For a direct image build: `docker build -f deploy/Dockerfile --target api .` (or --target web); root build context is required.

## Rollback

There is no HEAD release to reset to. Keep the private snapshot until the owner approves and versions a baseline. Before rollback stop application processes you started, preserve later owner edits, and review this exact map. Do not use git clean/reset, volume removal or a database restore for these source moves.

The private guarded Node helper reverses only the three move groups and restores changed original-file bytes from the verified snapshot. It rejects changed/unexpected source files, changed Git state or damaged snapshots before writing. It never touches .env, dependency installs, SQL data, volumes or certificates. It removes only emptied move directories (nonrecursive). The new move document remains as a record.

```powershell
node .local/restructure-184598c0-fa98-4325-9d58-43e6ac229a7b/rollback.mjs --check
# Only when rollback is intended, after the check and stopping owned processes:
node .local/restructure-184598c0-fa98-4325-9d58-43e6ac229a7b/rollback.mjs --apply
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
```

The --check path is validated; --apply is not executed during this task. If later source changes cause rejection, reconcile manually instead of bypassing checks. Rebuild images with the corresponding Dockerfile path after a rollback while keeping the same Compose project/env/volume identity. Existing ignored build output was preserved during verification; rebuild before using compiled startup.

## Results — 20 October 2026

| Check actually performed | Result |
| --- | --- |
| Baseline: npm test; test:recovery; test:release-tools; build | 154 application + 3 recovery + 2 release-guard tests passed; zero failed/skipped; type checks and production build passed |
| Frontend group: build and isolated loopback Vite startup | Type/build passed; HTML served and main.tsx transformed from relocated config |
| Backend group: complete existing test/guard/build scripts | 154 + 3 + 2 passed; zero failed/skipped; all type/build checks passed |
| Deployment group: tool guards and build | 3 + 2 passed; type/build passed |
| Both Compose files: dummy env, config --quiet and sanitized comparison | Passed; normalized config unchanged except build.dockerfile; identical project/volume/mount/port/network/security/health structure |
| Existing scripts/tests JavaScript syntax | All nine passed |
| CLI migration discovery and rerun in another new disposable DB | All eleven root SQL files applied; second run succeeded |
| admin:create relocated entrypoint | Resolved and retained noninteractive-terminal refusal; interactive creation not rerun, no admin created |
| Byte comparisons and mechanical diff review | Business source/HTML/Nginx/SQL/lockfile/unaffected scripts unchanged; tests only expected import substitutions; real .env unchanged |
| Active stale-path search; Markdown local links | No obsolete executable consumers; all local links resolve. Historical tree/command examples remain explicitly historical |
| Current production Compose image/runtime/HTTPS/recovery | Full existing verify-release.mjs --disposable passed on Linux amd64 |

Baseline and boundary results: `.local/restructure-184598c0-fa98-4325-9d58-43e6ac229a7b/<stage>-results.json`. One incomplete frontend attempt failed after an exact-match Dockerfile edit stopped on line endings, before Vite path updates were complete. Finished the same group and reran successfully; failed evidence is retained as frontend-incomplete-results.json, not counted as a pass. No application logic defect was involved.

Current production evidence: `.local/phase7a-a07c6fe90185c09d/result.json`, build/startup/migration-failure/startup-failure/cleanup logs. Fresh project `fleet-phase7a-a07c6fe90185c09d`, owned volume `fleet_phase7a_a07c6fe90185c09d_db`, only 127.0.0.1:9443 published. Eleven migrations initialized from empty storage; database/API/web readiness, static assets, Secure/HttpOnly/SameSite cookies, proxy trust, CSRF/Origin and live role/guest rules passed. Fleet/document renewal/reminders/maintenance parts/breakdown triage/repairs/jobs/work/location/report workflows passed. Container recreation preserved data/sessions; restarts did not duplicate reminders; failed migrations blocked startup and rolled back the ledger.

Production backup/restore compared all 31 application tables' exact values/relationships (excluding deliberately volatile session/login_attempts), not just counts. Restoration clears those two volatile tables under the existing policy; fresh password login, permissions/settings/read state, histories, new references/identities and reminder evaluation passed. Independent source/restored report and CSV expectations matched 14,400 completed seconds, three sessions and four daily segments (one and three worker-hours).

Retained disposable backup: `.local/phase7a-a07c6fe90185c09d/backups/fleet-backup-2026-10-20T10-50-43-334Z-58a847b6-94bd-458c-8c2b-ff2d45ae842d.dump`, plus its checksum manifest. This is fixture data inside an ignored operator/SYSTEM-only directory, not a company/off-device backup. Only the run's owned resources were removed after the volume-label check; no broad cleanup. Temporary env/certificates and unique image tags were removed. The separate password-authenticated test cluster was stopped and its exact temporary source/dependency/database/password directory removed; original development data, .env, ignored output and earlier evidence were preserved. The original-file rollback snapshot remains private and ignored.

## Limits and next phase

No CI or lint script exists; none was invented or added during file movement. Host clean npm ci/advisory scanning and fresh visual browser/physical-phone checks were not performed. Docker did run the existing lockfile's npm ci in its build stage. The fresh rehearsal is amd64 only; no fresh ARM64 build/emulated run or native Pi result is claimed. Preserve historical Phase 4B exec-format failure and Phase 7A emulated ARM64 build/probe success as separate evidence. Full ARM64 stack, native Pi, actual LAN/VPN/firewall/DNS, trusted certificate renewal, reboot/power/storage, off-device recovery, physical-phone GPS/manual WhatsApp and human acceptance remain pending. This is not production-readiness certification.

The branch remains main with no HEAD and an empty index. All 89 original non-ignored files are accounted for at their unchanged or mapped destinations; the new move document makes 90 current files. No secrets/data/certificates moved into Git. The source snapshot is the rollback anchor until separately authorized versioning; do not discard it. Recommended improvement Phase 3: existing-check CI with isolated PostgreSQL, clean-checkout reproducibility and reviewed baseline/versioning; platform/company acceptance is separately authorized business Phase 7B. No shared-core extraction, engine/framework change, feature work or dependency upgrade is included. Phase 3 was not started; no commit/push/publication/deployment.
