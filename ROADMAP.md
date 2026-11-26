# Functional baseline roadmap

Selected source baseline is 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf. This roadmap describes the consolidated main development workspace. Removed later work remains in the protected rollback archive. No new feature or deployment is authorized.

## Delivered in this baseline

Accounts/guest policy/permissions/audit, fleet records, documents/renewals, expiry reminders/manual sharing, maintenance/parts, repairs, breakdown triage/notifications, worker directory, jobs/assignments/reservations, actual work/location, daily/worker reports/CSV, verification CI and scoped mobile-layout fixes are implemented. They are not pending development tasks.

The original numbered business/restructuring phases remain historical evidence in [VERIFICATION.md](VERIFICATION.md) and the dated audit/restructuring documents. Stage 2.3 proposals are not application functionality and are not an active implementation commitment.

## Priority 1 — accept the baseline

1. Review the consolidation handover, rollback inventory and documentation.
2. Retain the completed disposable integration evidence in VERIFICATION.md. Evaluate separately authorized HTTPS/restore/browser rehearsal next; do not substitute the existing database.
3. Provision a separately approved disposable manual-testing environment. Use [ACCEPTANCE.md](ACCEPTANCE.md), exercising permissions and negative cases as well as successful forms.
4. Record actual failures by source revision, fixture, role and device. Fix only reproduced defects under a separately approved scope.
5. Review the remaining documentation-only diff before any commit. No current hosted result is claimed for that diff; no merge from another workspace is needed.

## Priority 2 — choose one retained functional increment

Later uncommitted implementations are preserved, including document categories/30-day reminders/dashboard, repair-to-booking guidance, RM advances, attendance/monthly processing and newer job UX. Do not reimplement them or reintroduce all changes at once.

Choose the next business goal after baseline acceptance. Monthly attendance is the latest substantive office workflow, but re-adoption requires reviewing its complete source, permissions, tests and migration dependencies. The retained candidate has migrations 012–015; none belongs to this baseline or is approved for an existing database.

Recover a complete vertical slice into a reviewed candidate, preserve migration bytes, rerun relevant isolated integration/build/browser checks and obtain office acceptance. Do not select only a screen while omitting its backend or schema.

## Policy-gated work

- Petty-cash fund balances/onboarding, financial exception handling and broader settlement/correction authority.
- Attendance working-day/holiday/effective-date rules, historical inactive-worker entry, office-entered own visibility, activity/lunch/OT review and monthly approval/reopening.
- CSV/device import after obtaining a sanitized source sample and worker mapping.
- Requested crane capacity versus dispatched crane versus charge basis, substitution authority and commercial quotation/order rules.
- Payroll rates, overtime multipliers and deductions remain outside scope. No automatic salary deductions.

Confirmed requirements and remaining decisions are retained in [docs/company-implementation-plan.md](docs/company-implementation-plan.md).

## Deployment and security gates

Current production readiness is not established. Native Pi/current ARM64 runtime, physical-phone behavior/GPS, LAN/VPN/DNS/firewall, certificate trust/renewal, reboot/power/storage, off-device recovery and staff acceptance remain pending.

The existing recovery-v2 handoff is blocked in the preserved later candidate. This baseline's older scripts do not remove that finding or supply an approved production procedure. Trusted-observation proposals remain diagnostic-only, with no continuation authority, and require separate review/authorization before any implementation.
