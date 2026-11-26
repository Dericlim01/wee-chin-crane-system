# Selected baseline and retained functional requirements

Consolidated 14 November 2026 into the single main workspace. Source baseline is 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf. This is a delivery inventory and requirements register, not feature implementation or database authorization.

## Delivered at the selected commit

The baseline implements accounts/roles/guest policy/audit, vehicles, document applicability/expiry/renewals, 14/7-day/day-of/overdue reminders/manual WhatsApp, maintenance with exact part lines, repair/progress/status restrictions, breakdown triage, worker directory, jobs/assignments/reservations, actual job work/location and daily/worker reports with CSV. Relevant tests exist. Current checks and historical evidence are distinguished in [../VERIFICATION.md](../VERIFICATION.md).

Work sessions are not general attendance. The basic Overview is not the later operations dashboard. No shared package, payroll engine, upload subsystem or desktop/offline implementation exists.

## Preserved later implementations — not active in this worktree

The verified protected rollback archives retain all removed source, tests, migrations and plans. These later implementations are no longer in active main source. Useful preserved work includes:

| Candidate slice | Retained implementation | Re-adoption requirements |
| --- | --- | --- |
| Office/documents | Dashboard, permission grouping, category management/Insurance, 30-day reminder and category history/invalidation | Review 012 and every consumer; test permissions, dates/reminders and schema readiness. |
| Maintenance/repairs | Clearer oil/filter/part guidance, repair-related bookings and explicit replacement/status review | Preserve existing booking and availability rules. Next-service fields stay deferred. |
| RM advances | Distinct purchase/wage requests, supervisor approval, issuance, receipts/returns/manual repayments, corrections and audit | Review 013, full authorization/arithmetic/transaction coverage and unresolved fund policies. |
| Attendance/monthly | Independent self/office punches, source/originals/corrections, fixed-window monthly view and office acceptance fixture | Review 014–015, overlap/ownership/history, exact migration dependencies and uncompleted release gates. |
| Job UX | Date-time picker/filtering, field validation, idempotent creation and layout improvements | Separate real API coverage from the final mocked browser run; rerun current integration. |
| Recovery diagnostics | v2 safeguards, Stage 1 and Stage 2.1 protocol/tests, Stage 2.3 amendments | Keep separate from product recovery. Cross-process operational handoff remains blocked. No collector deployment is implemented. |

Do not copy individual UI files into this baseline and call a feature complete. Restore only a separately reviewed complete slice. Do not edit migration bytes, fabricate ledger rows or migrate an existing database.

Retained-candidate limitations remain relevant on re-adoption: unsaved monthly-attendance drafts do not survive reload; the final job-picker browser checks used mocked API responses; and current-release 012–015 production/restore gates remain incomplete. None is established as resolved by this baseline build.

## Confirmed finance requirements

- Currency is RM, represented with safe exact monetary arithmetic.
- Clerks/supervisors may issue advances only after authorized supervisor approval. Authorized supervisor self-approval is permitted.
- Purchase advances, wage advances and petty-cash expenses/funds remain distinct. Issuance is not automatically a final expense.
- Record receipt details, retaining paper separately. A missing receipt requires an explanation.
- Record purchase expenses and returned cash, and wage repayments manually. No automatic salary deduction.
- Prevent over-return/over-repayment without an explicitly approved exception policy. Preserve original/correction events, versions, actors and audit transactions.
- Opening fund balances, historical onboarding, approval limits, due dates, exceptional settlement/write-off/overspend and wider reconciliation authority remain unresolved. Do not silently create zero funds.

The later advance foundation exists in preserved work; it is not delivered in this selected baseline. The petty-cash fund ledger remains incomplete even there.

## Confirmed attendance requirements

- Retain the physical punch-card workflow. Office staff may retrospectively transcribe daily punches for workers with or without accounts under approved grants. Preserve existing worker self-clock functionality when re-adopting it.
- Use Asia/Kuala_Lumpur. The confirmed normal window is 08:00–17:00 with 12:00–13:00 lunch excluded, yielding eight hours only when the completed punches cover the full window.
- Preserve actual punches, source and original values. Missing checkout is incomplete, with no completed-day total. Supervisor-only reasoned backfill/correction retains actor, timestamp, version and history.
- Support separate non-overlapping intervals and prevent duplicate self/manual entries. Do not invent a punch or mark no recorded work as absence.
- Early crane collection and late return from field work are not automatically OT.
- Record actual lunch-period work separately from normal hours and ordinary OT. No paid-lunch multiplier is agreed.
- Office repair/work outside normal hours is only potentially eligible for review, including days without crane assignments. Future eligibility records need reason, activity context and review; no payroll calculations.
- Do not duplicate job work records as attendance. Future links must preserve planned assignments versus actual work and must not treat vehicle-level repairs as worker-time proof.

Remaining decisions include working-day/rest-day/holiday and effective-date rules, inactive-worker historical entry, office-entered own visibility, activity/lunch/OT submit/review/correction authority and monthly approval/reopening. No rates, deductions or payroll rules may be inferred.

## Import, reports and commercial requirements

Future attendance CSV import needs a sanitized device/software export or current workbook, stable worker mapping, strict dates/timezone, preview/validation, durable row/batch provenance, cross-source duplicate protection and audit. Native XLSX format/dependency is a separate decision. No importer is implemented here.

Preserve requested crane capacity, actual dispatched crane and charge basis separately if commercial work is approved. Larger substitutions require an explicit authorized decision; never silently change requested capacity or price. Do not assume monthly extensions, operator qualifications or overtime/pricing rules.

Quotation ordering may be flexible and a permitted backdated business date must remain distinct from accurate audit creation time. PDF/invoice/pro-forma designs need approved fields/templates and dependency review. These are retained requirements, not commitments or existing functionality.

## Preserved security boundaries

Stopping architecture expansion does not waive accepted security findings. Windows remains authoritative for evidence authenticity, the Pi remains untrusted, source/broker/collector signing purposes remain separate, and Windows must independently verify returned bytes. Collector signatures do not establish measurement truth.

Stage 1/2.1 diagnostic boundaries remain authority: none and continuation: blocked in the preserved candidate. No acknowledgement reconstruction, quarantine clearing, renewal, retry, migration/restore/startup permission or PostgreSQL observation is introduced by this baseline preparation. Stage 2.3 proposals remain NOT AUTHORIZED and are not copied into an active implementation roadmap.

## Next increment

First obtain baseline integration/manual acceptance using disposable data. Then select one retained functional slice, review its complete dependencies, agree only genuinely blocking policy questions and rerun relevant tests/builds before office acceptance. No feature implementation, merge, commit, push or deployment is authorized by this document.
