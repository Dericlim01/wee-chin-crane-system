# Baseline functional acceptance — pending human checks

Source baseline is 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf. Updated 12 November 2026. No staff approval or current browser/integration run is recorded by this preparation.

Use only a separately approved disposable target under [docs/environments.md](docs/environments.md). No default login exists. Bootstrap a synthetic admin interactively, then create synthetic clerk/supervisor/worker accounts and worker profiles. Never enter real personnel, vehicle/customer data or company credentials.

Record candidate, tester, role, date, device/browser, fixture identity, actual result and issue reference for every case. All results below remain Pending.

| Order | Steps | Expected result | Result |
| --- | --- | --- | --- |
| 1 Accounts/access | Sign in/out; create synthetic roles/accounts through supported admin screens; try restricted screens as worker and guest. | Sessions and permissions behave correctly, unauthorized access is denied, administrator controls require admin, final active admin is protected. | Pending |
| 2 Fleet | Add synthetic crane/vehicle using required fields, view/edit, inspect history and archive/restore an unrestricted vehicle. | Validation and version conflicts are clear; corrections/history remain; operational status is explicit. | Pending |
| 3 Documents | Review applicability, enter a document, renew it and inspect retained terms/history. | Dates use Malaysian calendar rules; no upload is requested; old terms are preserved. | Pending |
| 4 Reminders | Use separately approved deterministic synthetic dates for 14/7 days, expiry day and overdue; read and prepare manual WhatsApp sharing. | Current milestones deduplicate; per-account reads remain separate; the user chooses recipient and sends manually. No 30-day milestone in this baseline. | Pending |
| 5 Maintenance | Record service with zero/multiple exact part lines, correct with a stale-version attempt, inspect history and authorized void. | Parts/specifications/units remain exact, validation and grants hold, voids remain available and read-only. | Pending |
| 6 Repair/breakdown | Submit text-location breakdown, deny GPS, acknowledge and link/create repair; add progress and close; explicitly review vehicle status. | Text submission works, triage/repair restrictions hold, status does not become available automatically. | Pending |
| 7 Jobs | Create worker profiles with/without accounts, draft/schedule jobs, try overlapping and back-to-back reservations, reschedule/cancel with allowed roles. | Eligible assignments persist; overlap rejects atomically, adjacent bookings work, cancelled jobs release reservations and preserve history. | Pending |
| 8 Actual work | As a linked worker start an assigned scheduled job, update text location and finish. Exercise authorized office historical entry/correction/void. | Actual/planned times and sites remain separate; running/overlap/ownership/reason/version restrictions hold. | Pending |
| 9 Reports | Review independently expected completed and cross-midnight work, running/voided sessions, own/office access, pagination totals and explicit CSV. | Completed clipped totals and counts are correct, running time is separate, private fields stay private and CSV matches the full authorized filter. | Pending |
| 10 Responsive UI | At 320/375/390/768/1440 widths inspect Jobs/My assignments, Work and Reports with long identities; use keyboard, scrolling and error/empty states. | Actions/headings remain visible, no unintended page-wide overflow, wide tables scroll and errors preserve values. | Pending |
| 11 Real devices | After separate approval, repeat on actual office/phone browsers, native inputs, touch/zoom and GPS denial/availability. | Device behavior is demonstrated, not inferred from emulation. | Pending |

The original Overview is a welcome/workspace screen. Do not expect the preserved later dashboard, finance, independent attendance/monthly page, Insurance category management or newer job picker here.

Do not mark no recorded work as absence or treat work-session reports as payroll/vehicle runtime. No overtime, wage or lunch-rate calculations are implemented.

Production HTTPS, Pi, network/certificate, off-device restore and staff acceptance are separate release gates. Historical acceptance instructions are not evidence of a pass. Keep every human result Pending until actually performed and recorded.
