# Fleet office roadmap

## Phase 1 — Foundation (complete)
React/TypeScript responsive shell, Express API, PostgreSQL migrations, sessions, login/logout, five roles, named permissions, guest policy, account administration, audit trail, initial-admin CLI, private Docker/Nginx preparation and API security verification.

## Phase 2 — Crane and vehicle records (complete)
1. Versioned vehicle schema: required asset code, optional registration/capacity, type, brand/model, operational status, notes, actor/timestamp metadata, archival and edit version. Case-insensitive identifiers stay reserved after archival.
2. Responsive register, search/filter/sort/pagination, details, add/edit, archive confirmation, restore and scoped change history. Separate view/create/edit/archive/restore/history permissions, including configured guest editing.
3. Real-PostgreSQL migration preservation and direct API/security/atomicity/concurrency tests; desktop and phone browser verification, including stale edits, retained form values and guest edits. Historical results are recorded in VERIFICATION.md.
4. Phase 2 acceptance: 22 tests passed, including the 10 Phase 1 security tests; type checks and production build passed. Docker runtime and ARM64 execution remain unverified.

## Phase 3 — Documents and renewal history (complete)
1. Migration 003: extensible PMA/PUSPAKOM/ROAD_TAX catalogue, applicability (cranes Required; others explicitly unconfigured), separate DATE-based terms with one database-enforced current term and linked predecessors.
2. Add/correct/renew/applicability workflows, retained read-only renewal history and archived-vehicle mutation restrictions. Separate configurable permissions; guest creation/correction/renewal subject to login policy and linked-vehicle access. Version/term-ID conflicts and atomic audit persistence.
3. Responsive vehicle document section and searchable/filterable/paginated office overview, including missing required documents. Malaysia business-date indicators computed per request; no compliance determination.
4. Historical Phase 3 acceptance: 33 tests passed (10 security, 12 vehicle, 11 document), type checks and production build passed; desktop and 390×844 phone/guest browser checks. Migration preservation, current-term uniqueness, concurrent mutations and rollback injection verified. Reminders are introduced separately in Phase 4A; uploads and later modules remain deferred.

## Phase 4A — Persistent expiry reminders and manual sharing (complete)
1. Migration 004: persisted reminders unique per term/expiry revision/milestone, per-account read state and configurable reminder read/acknowledge permissions. Admin/clerk/supervisor defaults; worker/guest access disabled by default. Guest viewing can be granted, acknowledgement requires an account.
2. Lightweight backend startup/minute evaluation using Malaysia business dates: 14-day (8–14), 7-day (1–7), expires today and expired. Missed-run catch-up generates only the current milestone. Vehicle locks, database deduplication and immediate transactional/query eligibility checks handle concurrent corrections, renewal, applicability and archive/restore.
3. Responsive notification inbox, authorized unread count, filters/pagination, mark-read/all, vehicle/document links and explicit manual WhatsApp preview/link. User chooses recipient and sends; no server delivery or WhatsApp automation. Reminders cannot run while the backend is off.
4. Acceptance: 45 tests passed (all 33 existing plus 12 reminder tests), type checks and production build passed; desktop and 390×844 phone workflows verified. Disposable verification cleanup preserved development data and .env. See VERIFICATION.md. Stop before Phase 4B.

## Phase 4B — Deployment preparation and backup verification (preparation complete)
1. Explicit private bind/hostname/origin/certificate/storage configuration, Nginx template and health check, migration checks on every API container start, bounded logs and protected recovery tooling. DEPLOYMENT.md and RECOVERY.md contain Windows rehearsal, eventual Pi startup, private DNS/HTTPS/VPN/firewall, scheduling/off-device backups and microSD-to-SSD procedures.
2. Isolated Linux x86-64 Docker build/runtime rehearsal covers HTTPS sessions/CSRF/permissions, representative vehicles/document renewals/reminders, container recreation persistence, health/port checks and injected migration failure. Verified logical restore compares all recovery tables and exercises the restored app. Local PostgreSQL backup/restore and recovery guard tests also run; exact results are in VERIFICATION.md.
3. ARM64 image variants confirmed in registry manifests. ARM64 build attempt failed because this Docker engine cannot execute ARM64 build commands; no emulation/system settings were changed. ARM64 build/execution and native Pi/storage/reboot/real LAN-VPN-device checks remain deployment gates. Agree actual hostname/IP/VPN/certificates, recovery targets, retention and off-device destination before separately authorized deployment. No live deployment or Phase 5 work.

## Phase 5A — Completed maintenance history and parts used (complete)
1. Migration 005: vehicle-linked completed work, Malaysia calendar DATE, category, required summary, optional provider/readings, notes, actor metadata, versions and reasoned voiding. Ordered part lines retain exact names, brands, model/part numbers, quantities, units and notes without a shared catalogue.
2. Vehicle maintenance section and paginated office register, search across vehicle/work/provider/parts, category/date/vehicle/void filters, add/correct/detail/history and void confirmation. Archived vehicles and voided records are read-only; operational status is never changed automatically.
3. Configurable view/create/edit/void/history permissions and linked-vehicle permission checks, guest policy, concurrent edit/void protection and atomic record/parts/audit writes. No hard deletion or void restoration.
4. Acceptance: 58 application tests (45 existing + 13 maintenance) and 3 recovery guards passed; type checks and production build passed. Desktop and 390×844 phone workflows verified using disposable data. Migration preservation, direct API bypass attempts, Malaysian dates, duplicate-free search, concurrency and injected part/audit rollback tested. Phase 4B Docker evidence remains historical; ARM64/native Pi checks remain pending. Stop after Phase 5A.

## Phase 5B — Office repair tracking and operational status (complete)
1. Migration 006: readable repair references, problems, reported timestamps, state, provider/estimated completion DATE, start/close metadata, required resolution/cancellation reasons, versions, append-only progress notes and same-vehicle maintenance links.
2. Office register and vehicle repair section, search/state/type/vehicle filters, pagination, case details/progress/history and permission-controlled correction/start/complete/cancel/link workflows. Closed cases are read-only; no hard deletion or reopening.
3. Case creation requires an explicit under-repair/out-of-service choice and vehicle-edit authorization. Vehicle-first locking coordinates creation, closure, generic vehicle status edits and archival; active cases block available/working and archival. Closing never automatically changes vehicle status. Maintenance and exact parts remain separate, with current void status on historical links.
4. Acceptance: 75 application tests (58 existing + 17 repair), 3 recovery guards, type checks and production build passed; desktop/390×844 phone workflows checked. Verification evidence and exact commands are in VERIFICATION.md and README.md. Preserve historical deployment evidence: no new Docker/restore rehearsal, ARM64 execution or native Pi verification. Stop after Phase 5B.

## Phase 5C — Worker breakdown reporting and in-app office notifications (complete)
1. Migration 007: immutable vehicle-linked reports, authenticated ownership/explicit guest contact attribution, scoped idempotency, append-only clarification, triage metadata and persistent submission notifications/per-account reads.
2. Phone-friendly report/own list, office register/search/state/vehicle/Malaysian submitted-date filters/pagination, acknowledgment, dismissal or same-vehicle repair linking/creation using Phase 5B status/version/audit rules. Pending review indicators and generic vehicle status/archive restrictions share vehicle-first locks.
3. Existing notification page contains separately authorized expiry and breakdown sections. Reading is separate from triage; current report/repair state remains visible after resolution. Optional manual WhatsApp text/link only; no automatic delivery, push, uploads or tracking.
4. Acceptance: 92 application tests (75 existing + 17 breakdown), 3 recovery guards, type checks and production build passed. Desktop and 390×844 phone workflows verified, including controlled location denial, validation preservation, notification reading, acknowledgement and concurrent triage conflicts. Verification and exact migration/startup commands are in VERIFICATION.md/README.md. Historical Docker/restore evidence and ARM64 failure remain unchanged; native Pi/ARM64 execution and new-release recovery rehearsal remain pending. Stop after Phase 5C verification.

## Phase 6A — Office jobs and assignments (complete)
1. Migration 008: independent worker profiles with unique codes/optional account links, versioned draft/scheduled/cancelled jobs, immutable identity snapshots, resource reservations and scoped auditing.
2. Office register/search/state/site/date filters, details/edit/schedule/cancel/history, worker management, simple day/week list agenda and private read-only My assignments. Guest office planning obeys existing policy; workers use current authenticated account linkage.
3. Half-open reservation windows, back-to-back support and serialized planning/resource locks prevent overlaps. Eligibility rejects inactive workers/archived vehicles/repair status/active repairs/pending breakdowns; later changes show Needs review without cancelling. Document warnings require existing vehicle/document grants and do not certify compliance.
4. Acceptance: 109 application tests (92 existing + 17 planning), 3 recovery guards, type checks and production build passed; desktop and 390×844 phone workflows verified. Migration preservation, privacy, CSRF, atomic rollback and fleet-change/concurrent booking races tested. Historical Docker/restore evidence remains unchanged; ARM64/native Pi/GPS/new-release restore checks remain pending. Stop after Phase 6A.

## Phase 6B — Worker work sessions, actual time and explicit location (complete)
1. Migrations 009/010: actual sessions separate from reservations, immutable identity/ownership snapshots, versions and void reasons, append-only locations, scoped retry keys and work permissions.
2. My assignments start actions/My work history; paginated office resource/date/state register, historical entry, reasoned finish/correction/void and scoped history. Server Start/Finish now, Malaysian actual-time editing, durations and planned-versus-actual warnings.
3. Shared planning/resource locks protect overlaps, cancellation and assignment removals. Original session ownership survives account relinking; later fleet issues do not block closure. Explicit text location with optional user-requested GPS and denial fallback; no continuous tracking or automatic status/reservation changes.
4. Acceptance: final review passed 132 application tests (109 existing + 23 work), 3 recovery guards, type checks/build and desktop/390×844 browser workflows. Additional coverage protects custom own-history privacy, account-relinked location actions/retries and cross-job running work without extending reservations. Successful mutations clear cached history before loading fresh events. Prior deployment evidence retained; Docker/restore was not rerun, ARM64/native Pi/physical-phone GPS remain pending. Stop after Phase 6B verification.

## Phase 6C — Daily working and worker reports (complete)
1. Migration 011 adds office/own view/export grants and non-voided reporting indexes. Reports are derived from actual work; no duplicate reporting tables or new notifications.
2. Office daily report with worker/job/vehicle filters, selected-worker range report, private My report, full-filter totals/daily breakdown, paginated segments and independently authorized source-work links. Explicit full-filter UTF-8 CSV with formula protection and clear size/range limits.
3. Inclusive Malaysian date ranges become half-open timestamps. Completed work is clipped/split at midnight; integer microseconds are summed before display rounding. Counts are distinct overall; running elapsed is separately provisional at one response time. Snapshots preserve historical identities; locations are selected as of segment end without later updates. Worker-hours never establish vehicle runtime, attendance or job completion.
4. Acceptance: **154 application tests (132 existing + 22 report), 3 recovery-tool tests, final type checks and production build passed**. Desktop/390×844 phone checks covered daily/worker/own totals, privacy, source links, date validation, empty results, pagination and explicit CSV download. Populated migration preservation and current correction/void effects tested. Stop after Phase 6C; deployment limitations remain below.

## Phase 7A — Current-release Docker and restoration (verified)
1. Fresh uniquely labelled x86 Docker project, current images, empty database/migrations, readiness/health, private HTTPS/cookies/CSRF/roles, Nginx-only port, migration failure gates, persistence and reminder restart deduplication.
2. Complete current-release production-tool logical backup/restore, exact application-table relationship/value comparison, restored authentication/read states/history, independently expected reports/CSV, running/corrected/voided work and new reference/identity generation. Disposable resources cleaned; protected test evidence retained. No business features or schema changes.
3. Historical ARM64 exec-format failure retained. Existing cross-architecture tooling now executes ARM64; unchanged API/web targets built for linux/arm64 and Node/Nginx probes ran under emulation. No host/software/platform workaround. Full ARM64-stack and native Pi remain pending.
4. Current 154 application tests, three recovery guards, two release-tool guards and type/build checks; final detailed evidence/attempts in VERIFICATION.md. Company checks in ACCEPTANCE.md are pending humans, not staff approval. Stop after Phase 7A; no push/deployment.

## Phase 7B — Native Pi and company release validation (proposed)
1. Confirm authorized Pi access, 64-bit OS/architecture and installed tooling. Rehearse current native ARM64 build/full HTTPS stack/restore on protected disposable storage; check ownership, capacity, resource use, startup/reboot/power and microSD/SSD recovery.
2. Agree real hostname/LAN address, VPN app-only routing/DNS, trusted certificate/renewal approach and off-device encrypted backup destination/retention/recovery targets. Verify actual allowed/denied network paths and Docker-aware firewall behavior under separate authorization.
3. Restore from an off-device copy with separately protected secrets/certificates; verify monitored scheduling/failures, operator recovery access and post-reboot operation. Workstation local restore does not establish these.
4. Complete office/worker acceptance on actual computers/phones, including physical GPS denial/success and manual WhatsApp sending. Resolve issues and record human results before a production-readiness decision. Live deployment requires separate instruction.

Historical evidence: Phase 4B x86 Docker/restore passed; ARM64 build failed with exec format error. No Docker/restore reruns in Phases 5A–6C; Phase 7A now supplies current-release x86 restore and emulated ARM64 build/probe evidence. Native Pi, physical phones, company networking/certificate trust, reboot, off-device restore and human acceptance remain pending. Payroll, overtime/attendance judgments, report approval, scheduled delivery, recurring jobs, uploads, inventory, purchasing, repair costs and background push remain deferred.

Paid WhatsApp integrations, unofficial automation, microservices and public exposure are outside this roadmap.

## Repository improvement phases (separate from business phases)

- Phase 1: repository audit completed on 19 October; historical findings remain in docs/repository-audit.md.
- Phase 2: mechanical frontend/backend/deployment-asset boundaries; one root npm package and root Compose/migrations/recovery contracts retained. Exact moves, verification and rollback are in docs/restructuring.md. No business work, dependency/schema changes or production access.
- Phase 3 (completed internal-modularity scope): narrow internal modularity, selected from audit F6. Consolidate ordinary PostgreSQL transaction lifecycle in vehicles, maintenance, repairs and breakdowns; retain domain authorization/locks/audits and characterize failure paths. See docs/internal-modularity.md and docs/shared-core-candidates.md. No shared-package adoption or desktop work.
- Remaining proposals: provider-appropriate CI, clean-checkout reproducibility, owner-authorized baseline versioning, lint/runtime policy and separately reviewed security hardening. The earlier CI-first suggestion is deferred by the current modularity request. Phase 4 preparation is recorded below; this earlier proposal is historical.

Native Pi/company release validation remains business Phase 7B; this repository reorganization does not complete those acceptance gates.

## Repository improvement Phase 4 — separated environments and private release preparation

Development, attested disposable integration tests and immutable production override; existing PostgreSQL 17/storage identities and Node recovery tooling retained. Add explicit merged-config/image/schema preflights and startup refusal for unknown migrations, without new SQL/business features. Exact commands/release/rollback and decisions: docs/environments.md; actual results: VERIFICATION.md. Company deployment/native Pi acceptance remain separately pending. Phase 5 verification/documentation is recorded below; this preparation did not authorize business development.

## Repository improvement Phase 5 — final regression and operational documentation

Current tests/types/build, stale-path/command checks, isolated production HTTPS/runtime/persistence/failure gates and independent-environment restoration. Optional existing-browser desktop/phone checks; preserve all application contracts, secrets, storage and prior ARM64 history. Correct authoritative recovery commands, document current boundaries and proposed reviewed main/int/prod promotion without creating branches or CI. Actual results/limitations: VERIFICATION.md. Human acceptance and native Pi/company gates remain pending. No business feature, commit, push, publication or deployment.

## Repository improvement Phase 6 — committed clean checkout and CI

Verify baseline b847cab88fb04f52a9f706524ad0225b42c4e841 in a local-only disposable Git clone, without ignored settings/storage/dependencies. Installation, types/build, 165 application and 18 tooling tests pass using the attested integration runner. Add a small read-only SHA-pinned GitHub Actions job for PRs and main/int/prod pushes; the first hosted run remains pending until separately authorized publication. Exact commands, isolation and manual HTTPS/independent-restore release gates: docs/environments.md; current evidence: VERIFICATION.md. No business/dependency/schema/permission changes, commit, push or deployment in this phase.

Next proposed repository/UI scope (not started): reproduce and fix the documented phone My assignments action-row and My report heading clipping, with focused desktop/phone and worker-access regression checks. Keep native Pi/company acceptance as separately authorized Phase 7B. No lint adoption, security-policy change or production-readiness claim is bundled.

## Focused phone-layout follow-up — 22 October 2026

Assignment/work/report panels now wrap action controls and long headings/identities, with scoped CSS and no business behavior changes. Before/after disposable Chromium checks cover 320/375/390/768/1440 widths, worker actions, report filters/states/CSV, keyboard focus and retained wide-table scrolling; details and current limits are in VERIFICATION.md. Source remains uncommitted for review. Physical-phone/touch/zoom/native pickers/GPS and staff acceptance remain pending; native Pi/company deployment gates are unchanged. No further UI redesign or Pi/network work is included.
