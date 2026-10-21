# Proposed initial Git baseline — review before staging

Current status (21 October 2026): this historical 107-file proposal was reviewed, staged and committed as `b847cab88fb04f52a9f706524ad0225b42c4e841`, with message `Initial baseline of private fleet application and operational tooling`. The unborn/index statements below describe preparation at the time, not the current repository. Subsequent CI/documentation changes require their own review; they do not change this initial inventory. Current clean-checkout verification is documented in [the environment handbook](environments.md#clean-checkout-and-github-actions) and [VERIFICATION.md](../VERIFICATION.md).

Initial review: 20 October 2026; line-ending policy finalized 21 October 2026. This is a prospective-source inventory and setup/reproducibility review, not a commit, clean Git checkout, release or production-readiness declaration. No staging, commits or Git ref/config changes are authorized in the application repository. The 21 October disposable Git check uses unreferenced objects/worktree restoration without staging or committing.

## Actual Git state

main is unborn: no HEAD commit, empty index and no local main/int/prod refs. The original preparation began with 105 untracked source/config/document files. The 21 October follow-up verified 106 candidates before adding the local attributes policy; all remain untracked. origin is an existing GitHub HTTPS remote without embedded URL credentials; its full URL was not printed and no remote was contacted. Existing branch tracking targets origin/main. core.autocrlf=true; core.eol/global excludes are unset and .git/info/exclude has no active rules. The actual workstation path is D:\GitHub\company-system\wee-chin-crane-system. No applicable AGENTS.md was found in the repository/ancestors.

## Exact proposed set

**107 files**, counted from the actual proposed inventory, listed individually below, including this document and .gitattributes. Keep one npm package/lockfile; do not add workspaces or shared-core dependencies. Application source, SQL, permissions and deployment behaviour remain unchanged. README and VERIFICATION gain review/evidence pointers only. The inventory, ignored/private classification and hash manifest are review evidence, not an instruction to git add all. Reconcile any later file or byte change before staging.

### Application frontend (19)

- frontend/index.html
- frontend/src/Breakdowns.tsx
- frontend/src/Documents.tsx
- frontend/src/Jobs.tsx
- frontend/src/Maintenance.tsx
- frontend/src/Reminders.tsx
- frontend/src/Repairs.tsx
- frontend/src/Reports.tsx
- frontend/src/Vehicles.tsx
- frontend/src/Work.tsx
- frontend/src/api.ts
- frontend/src/documents.css
- frontend/src/main.tsx
- frontend/src/maintenance.css
- frontend/src/reminders.css
- frontend/src/report-duration.ts
- frontend/src/style.css
- frontend/src/vehicles.css
- frontend/vite.config.ts

### Application backend (20)

- backend/src/access.ts
- backend/src/app.ts
- backend/src/breakdowns.ts
- backend/src/config.ts
- backend/src/create-admin.ts
- backend/src/db.ts
- backend/src/document-dates.ts
- backend/src/documents.ts
- backend/src/index.ts
- backend/src/jobs.ts
- backend/src/maintenance.ts
- backend/src/migrate.ts
- backend/src/reminders.ts
- backend/src/repairs.ts
- backend/src/reports.ts
- backend/src/start.ts
- backend/src/transaction.ts
- backend/src/validation.ts
- backend/src/vehicles.ts
- backend/src/work.ts

### Immutable migrations (11)

- migrations/001_foundation.sql
- migrations/002_vehicles.sql
- migrations/003_documents.sql
- migrations/004_reminders.sql
- migrations/005_maintenance.sql
- migrations/006_repairs.sql
- migrations/007_breakdowns.sql
- migrations/008_jobs.sql
- migrations/009_work.sql
- migrations/010_work_location_order.sql
- migrations/011_reports.sql

### Tests (15)

- tests/breakdowns.test.ts
- tests/documents.test.ts
- tests/environment-tools.test.mjs
- tests/jobs.test.ts
- tests/maintenance.test.ts
- tests/migration-safety.test.ts
- tests/recovery-tools.test.mjs
- tests/release-tools.test.mjs
- tests/reminders.test.ts
- tests/repairs.test.ts
- tests/reports.test.ts
- tests/security.test.ts
- tests/transaction.test.ts
- tests/vehicles.test.ts
- tests/work.test.ts

### Operational/development verification tools (12)

- scripts/backup.mjs
- scripts/deploy-check.mjs
- scripts/dev.mjs
- scripts/environment-rules.mjs
- scripts/pg-tools.mjs
- scripts/production-check.mjs
- scripts/restore.mjs
- scripts/test-application.mjs
- scripts/test-integration.mjs
- scripts/verify-browser.mjs
- scripts/verify-deployment.mjs
- scripts/verify-release.mjs

### Deployment assets (7)

- deploy/Dockerfile
- deploy/compose.development.yaml
- deploy/compose.integration.yaml
- deploy/compose.production.yaml
- deploy/nginx/05-create-template-dir.sh
- deploy/nginx/default.conf
- deploy/nginx/nginx.conf

### Documentation/history (12)

- ACCEPTANCE.md
- DEPLOYMENT.md
- README.md
- RECOVERY.md
- ROADMAP.md
- VERIFICATION.md
- docs/environments.md
- docs/git-baseline.md
- docs/internal-modularity.md
- docs/repository-audit.md
- docs/restructuring.md
- docs/shared-core-candidates.md

### Root package/build/Compose/templates/Git policy (11)

- .dockerignore
- .gitattributes
- .env.deploy.example
- .env.example
- .gitignore
- compose.dev.yaml
- compose.yaml
- package-lock.json
- package.json
- tsconfig.json
- tsconfig.server.json

## Exclusions and individual decisions

Existing .gitignore already excludes every identified private/generated location; no blanket source ignore was added. Its rules are self-contained (no dependency on global or local-only excludes). Keep these outside the baseline:

| Material / location | Decision |
| --- | --- |
| .env and any other real .env.* | Private settings/credentials; hash-only preservation check, never copied to verification source |
| .local/** | Private rollback/source snapshots, database cluster/storage, fixture archives/manifests, screenshots, logs, certificates and earlier evidence. None is required source; canonical tools are in root scripts/ and migrations/ |
| node_modules/**, dist/** | Generated dependencies/build output, reproducible from package-lock.json and commands |
| backups/**, certs/**; private-key/certificate/dump/log extensions in .gitignore | Private operational data; no certificate or dump is required as a tracked fixture |
| .git/** | Repository metadata/remotes/config, not baseline content; no internal snapshot objects promoted |
| Actual uploads/database storage outside those locations | No upload subsystem or separate root upload directory exists. Do not invent one; future runtime material needs explicit protected provisioning/review |

Ambiguous candidates were reviewed individually:

- .env.example and .env.deploy.example: include; placeholder-only private credentials, developer defaults and explicit production provisioning. They are not live settings or default accounts.
- compose.dev.yaml: include unchanged as the documented legacy developer path; do not rename/reuse its existing storage. deploy/compose.development.yaml, deploy/compose.integration.yaml and deploy/compose.production.yaml are distinct current definitions.
- deploy/nginx/05-create-template-dir.sh: required image startup source, include; it currently uses LF and .gitattributes enforces LF checkout.
- scripts/verify-deployment.mjs: include as explicitly historical Phase 4B tooling, not the current recommended verifier. Current commands use guarded scripts/verify-release.mjs. No script is silently removed.
- scripts/verify-browser.mjs and all tests: include required current verification tooling. No browser binary/profile, screenshot, private fixture dump or runtime account is included.
- docs/repository-audit.md, docs/restructuring.md, docs/internal-modularity.md, docs/shared-core-candidates.md, docs/environments.md and VERIFICATION.md: include reviewed history/architecture/commands and dated results. References to private evidence are references only; the evidence itself stays private. Historical findings do not become current pass claims.
- ACCEPTANCE.md: include; every staff acceptance result remains Pending.
- package-lock.json: include; public registry resolution/integrity data is not a credential. Direct declarations match the root manifest and dependency install hooks are inspected before execution.

No required source or migration is excluded. No screenshots or binary artifacts are needed in Git. Company branding and generic workstation/path references remain existing project documentation; approve repository visibility and company disclosure policy separately before any publication.

## Secret/data review

Locally inspect every prospective file with credential/private-key/provider-token/JWT/credential-URI patterns, literal/entropy review and comparison against sensitive real environment values held only in memory. Report filenames and categories only, never values or matching lines. Known findings are placeholder credentials, dynamic connection construction, synthetic fixture/security-negative-test constants, public lock integrity data and fixture/evidence identifiers. SQL seed targets are roles/permissions/settings/document-type/applicability configuration, not real accounts/vehicles/customer/job/work data. A heuristic scan is not a proof of absence; re-review the exact staged set after separate staging authorization.

Initial review details and preservation hashes remain restricted under .local/git-baseline-cd4a4716-6707-4d31-8810-c504c32660df/. No detected local environment value, private-key block, provider-token pattern, JWT credential or embedded HTTP credential has been identified in the proposed files. Review outcome and prospective-source test results are finalized below after execution.

## Repository-local line-ending policy — 21 October 2026

Active .gitattributes contains two rules, preserving existing migration/source/binary bytes while enforcing shell LF:

~~~gitattributes
* -text
*.sh text eol=lf
~~~

The effective system Git setting is core.autocrlf=true; it remains unchanged. Explicit -text disables text/EOL conversion for every path, including migrations, package/lockfiles and binary assets. The later shell rule re-enables text processing and requires LF for .sh paths on every checkout. Git still auto-detects binary diffs; no product asset is converted or added. There are currently no binary assets in the candidate set; disposable PNG/binary fixtures test future byte safety.

The actual loader backend/src/migrate.ts reads sorted SQL as UTF-8 and stores only name/applied_at in schema_migrations. Production preflight also compares names, not stored content digests. The release runbook hashes raw migrations/*.sql bytes in schema-inputs.sha256. In particular 006_repairs.sql and 007_breakdowns.sql contain CRLF; applying text=auto or eol=lf to them could change their Git blob/release hashes. They remain -text, without rewriting SQL, updating any checksums, accessing a database or running renormalization. Every existing migration/source byte must remain unchanged.

No existing .gitattributes, configured global attributes file or .git/info/attributes was present. Git attribute checks cover source, migration, shell and synthetic asset paths. A disposable repository outside the application tree uses the proposed safe source set only. It exercises Git clean/blob and actual worktree restore conversion, using unreferenced trees without an index/commit/ref promotion. Results and cleanup are recorded below; this does not create a committed application checkout or release.

## Prospective-source reproducibility procedure

Copy only the exact proposed paths into a new restricted disposable source directory **outside** this working repository. That dependency/build copy deliberately contains no .git, real environment files, dependencies, build output, storage, snapshots or prior fixture evidence. The separate focused attributes check below initializes a new disposable Git repository only for conversion testing. Install from the existing lockfile; save logs outside the source directory. No application startup/private data is required for compilation. Do not disable TLS or install system software.

Commands from that copied root, using this workstation's existing npm launcher:

~~~powershell
node D:\nodejs\node_modules\npm\bin\npm-cli.js ci
node D:\nodejs\node_modules\npm\bin\npm-cli.js run build
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:environment-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:recovery
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:release-tools
node D:\nodejs\node_modules\npm\bin\npm-cli.js run test:integration -- --disposable
~~~

Use a clean shell without database/Compose overrides. Integration tests may truncate fixtures only after generating their own project/account/database/volume/network and attesting its PostgreSQL cluster ID; they never fall back to development. No real .env is required for these commands. Docker builds/containers receive only reviewed copied source and newly generated test settings, not owner storage. npm ci uses normal certificate validation and locked registry resolutions; advisory scanning/system installation are not part of baseline preparation. See [environment handbook](environments.md) for private dev/prod settings, initial admin bootstrap, health/migrations, backups and immutable release procedures. Current authoritative tests are guarded; historical ad-hoc URLs are not authorization.

## Previous prospective-source results — 20 October 2026

**Passed prospective-source verification**, not a clean Git checkout. Copied exactly 106 proposed files to C:\Users\User\AppData\Local\Temp\fleet-baseline-source-pFhlm0\source, outside the working repository, without .git, real .env, prior dependencies/build output, storage or snapshots. Used a clean child environment, new empty npm config files and a private temporary npm cache; normal TLS remained enabled. No system software or global npm configuration changed, and no advisory scan was credited.

| Command in copied source | Result |
| --- | --- |
| npm ci | Fresh locked install passed; lockfile bytes unchanged |
| npm run build | Frontend/backend/test type checks and production build passed |
| npm run test:environment-tools | 12 passed |
| npm run test:recovery | 3 passed |
| npm run test:release-tools | 3 passed |
| npm run test:integration -- --disposable | 165 application tests + the same 18 tooling guards passed, zero failed/skipped; container type checks/build passed |

The guarded integration project was fleet-test-1f80335d52855041207f2a487040530c, with its own generated credentials, database, network and labelled volume. It reports passed/cleaned/imageCleaned=true. This proves the selected source does not depend on private rollback folders, a real env file or existing development fixtures for the checked commands. It does not prove checkout line-ending conversion, bit-for-bit image reproducibility, production provisioning, native Pi or company acceptance. No fresh production HTTPS/restore/browser/ARM64 run was needed for documentation-only baseline preparation; the earlier results remain dated evidence in VERIFICATION.md.

Private source/install/test logs, hashes, sanitized secret-review categories and disposable integration results are retained under .local/git-baseline-cd4a4716-6707-4d31-8810-c504c32660df/. The source-copy parent is removed only after exact ownership/path checks and final byte comparisons; cleanup evidence is finalized before handover. No private backup or screenshot is proposed for Git.

The final local review found no unresolved suspected live secret in the proposed files. This statement is limited to the documented patterns/context and known-environment comparison, not a guarantee. Reviewed finding categories by filename: .env.example and .env.deploy.example (placeholders); compose.yaml and deploy/compose.integration.yaml (runtime interpolation); README.md/RECOVERY.md/DEPLOYMENT.md/VERIFICATION.md (documented disposable examples and evidence identifiers); scripts/test-integration.mjs, scripts/verify-deployment.mjs, scripts/verify-release.mjs (generated fixture settings/connection assembly); tests/*.test.ts and tests/environment-tools.test.mjs, tests/recovery-tools.test.mjs, tests/release-tools.test.mjs (synthetic fixture/negative-test constants); package-lock.json (public resolution/integrity metadata). No values or matching lines are reported.

Exact preparation changes: README.md (review pointer), VERIFICATION.md (prospective-source evidence), new docs/git-baseline.md (this inventory/setup review). Ignore rules, Git configuration/index/refs, application code, SQL, dependencies, deployment behaviour and real private data remain unchanged. No CI, phone-layout or Pi work.

Suggested initial commit message: Initial baseline of private fleet application and operational tooling

Before the initial commit: review the complete 107-file inventory, active .gitattributes and public/private policy; refresh the exact final set/secret review if anything changes; separately authorize staging, review the staged diff/names and exclusions, and separately authorize the commit. The previous line-ending blocker is addressed by the local policy, subject to the focused Git verification below. Do not stage runtime data or force-add ignored material. No commit/tag/branch/remote changes, CI, phone-layout fixes or Pi deployment are performed here. Native Pi/network/certificate/reboot/off-device/physical-phone/human acceptance gates remain pending.

## Focused Git conversion verification — 21 October 2026

**Passed.** Effective Git checks show -text for every migration/non-shell source and synthetic binary path; .sh resolves to text with eol=lf. No filter, ident or working-tree-encoding transformation was found. core.autocrlf remains true in the application repository; no Git setting was edited.

A fresh protected disposable Git repository was initialized outside this working tree, containing only the 107 safe proposed paths and three synthetic fixtures (PNG, raw binary, CRLF shell). No real .env, credentials, database, dependencies, build output, snapshots or prior fixture evidence was copied. The test used git hash-object --path/--stdin to exercise clean conversion, git cat-file to inspect blob bytes, unreferenced git mktree objects and git restore --source=<tree> --worktree for actual checkout filtering. No git add, index writes/staging, commit, ref promotion, branch switching or remote access was used; the disposable index stayed empty and HEAD stayed unborn.

| Per-command disposable setting | Result |
| --- | --- |
| core.autocrlf=true; core.eol=native | Passed |
| core.autocrlf=true; core.eol=crlf | Passed |
| core.autocrlf=false; core.eol=crlf | Passed |
| core.autocrlf=input; core.eol=lf | Passed |

For each case all **107 proposed files** retained their expected blob and restored-worktree SHA-256 values. All **eleven migrations** exactly matched their original raw-byte hashes, including the existing CRLF in 006/007; no stored/release checksum or SQL was updated. The existing Linux helper restored byte-for-byte with LF. The deliberately CRLF synthetic shell normalized to LF in its blob and remained LF after restore; both shell files passed Git Bash syntax-only checks. Both binary fixtures retained exact bytes, and Git's binary-diff auto-detection recognized the PNG. No actual binary product asset exists in this baseline, so synthetic coverage is labelled explicitly rather than claiming a real asset test.

Exact local attribute inspection command:

~~~powershell
git check-attr text eol -- migrations/006_repairs.sql migrations/007_breakdowns.sql deploy/nginx/05-create-template-dir.sh frontend/src/main.tsx
~~~

Private per-file migration hashes, attribute records, conversion matrix and preservation/cleanup evidence remain ignored under .local/line-endings-b981f12d-68b8-4e2f-abdb-513f8f961db4/. The disposable Git tree and synthetic fixtures are removed only after verifying the exact owned temporary path. Final documentation changes are separately blob/restoration-checked and byte-compared with the full final 107-file set before cleanup.

Only .gitattributes (new), docs/git-baseline.md and VERIFICATION.md change in this follow-up. All original migration/application/dependency/deployment/ignore bytes and real environment fingerprints remain unchanged. Main/HEAD/index/settings and older private snapshots remain intact. Broader application tests/builds were not repeated: no application input changed, and byte-level Git conversion is the affected contract; prior 165 application + 18 tooling/type/build evidence remains dated 20 October.

**The technical line-ending staging blocker is resolved.** The proposed inventory is now 107 files, counted from the actual filesystem/Git untracked inventory, including .gitattributes; no synthetic fixture belongs in that set. Private/generated exclusions are unchanged. Review the exact final set and policy, then separately authorize staging, staged secret/diff review and the initial commit. No staging/commit/branch/tag/remote/config change, CI or Pi work was performed.
