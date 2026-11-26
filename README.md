# Wee Chin Fleet Office

See [Code structure and testing](docs/code-structure.md) for the backend and frontend feature modules and formatting commands. See [Manage vehicle types](docs/vehicle-types.md) for catalogue administration and its database upgrade.

See [Monthly jobs](docs/monthly-jobs.md) for continuous hire periods, extensions, crane/worker replacement history, and the actual-work register now available inside Jobs. This feature requires migration 016; existing jobs remain daily by default.

The single development workspace is D:/GitHub/company-system/wee-chin-crane-system on main. Its source baseline is commit 9abc7e243bfee2ee1aec2f3359e60dd58c3503cf, "fix: improve mobile layout responsiveness". Documentation was consolidated on 14 November 2026. The current working tree also includes the job-page improvements and the backend/frontend module refactor described in the structure guide; migrations now include 012_vehicle_types.sql, 013_vehicle_measurements.sql, 014_vehicle_subtypes.sql, 015_job_other_assignments.sql and 016_monthly_jobs.sql, 017_breakdown_location.sql, 018_field_casing.sql, 019_clearer_permission_names.sql (intentionally empty) 020_notifications.sql and 021_job_pricing.sql after 001–011.

The later functional/experimental changes have been removed from active source and preserved in a verified protected rollback archive outside Git. The existing private .env remains unchanged and ignored; it was not the verification database configuration. The module refactor preserves that configuration and does not alter the configured database schema. This is not a production-ready release.

## Implemented functionality

| Area | Available in this baseline |
| --- | --- |
| Accounts and access | Admin-created accounts, configurable role permissions, login-required/guest policy, server-side sessions, CSRF checks and audit events. No public registration or default login. |
| Fleet | Crane/vehicle register, details, corrections, operational status, archive/restore and scoped history. Operational status does not establish document compliance. |
| Documents | Applicability, expiry dates, renewals and retained document history. No uploads. |
| Notifications | Top bar bell dropdown per signed-in account: crane documents at 14 days and once a day within 7 days, new jobs (office), job assignments (assigned workers), and crane breakdowns (office), with unread state and mark-all-read. Requires migration 020. No background phone push or automatic WhatsApp delivery. |
| Maintenance | Completed service/repair/inspection records, exact parts/brand/part number/quantity/unit, readings, corrections, void reasons and history. |
| Repairs and breakdowns | Office repair cases/progress, maintenance links, explicit vehicle-status decisions, worker breakdown reports and office triage. Closing a case does not automatically make a vehicle available. |
| Planning | Worker directory, daily/monthly jobs, monthly extensions and dated crane/worker replacement history, eligibility checks and overlapping reservation protection. |
| Job pricing | Per-job quotation (daily rate, OT rate per hour) and a daily charges list for daily and monthly jobs: change any day's price, record deductions with reasons, and OT hours at a flexible rate. Separate view/edit price permissions; workers never see prices. Requires migration 021. See [Job pricing](docs/job-pricing.md). |
| Actual work | Own and office-recorded job work sessions, start/finish, explicit location updates, corrections and voids. Actual work does not rewrite planned reservations. |
| Reports | Daily office, worker and own-work reports, Malaysian day boundaries, clipped completed durations and permission-controlled CSV export. Worker-hours are not vehicle operating hours. |
| Responsive UI | One page frame and header size on every page; standard register layout (header, summary cards, filters, result cards, pagination); one 44px field style with auto-growing text areas; one dd/mm/yyyy date and date-time picker; live Malaysia clock in the top bar; phone sidebar opens as a drawer over the page. |

The [office Overview](docs/office-overview.md) shows tomorrow's jobs, a monthly job calendar and vehicle document expiries for clerks, supervisors and administrators with the relevant permissions. Other accounts retain the welcome/workspace screen.

## Architecture

- One private npm package and lockfile. No monorepo/workspace, shared-core dependency, desktop runtime or offline implementation.
- React 19 and Vite 7 frontend in [frontend/src](frontend/src).
- Express 5 API in [backend/src](backend/src), PostgreSQL 17 via pg, and Zod validation.
- [backend/src/app.ts](backend/src/app.ts) installs authorization and domain APIs. [backend/src/index.ts](backend/src/index.ts) starts the API, reminder scheduler and cleanup.
- Root [migrations](migrations) contains 001–016, including the [vehicle type catalogue](docs/vehicle-types.md), [job resource selections](docs/job-selections.md) and [monthly bookings](docs/monthly-jobs.md). The runner applies pending SQL transactionally; it must never be pointed at an unreviewed existing database.
- [scripts](scripts) contains development, verification and legacy recovery tools. [deploy](deploy) contains Docker/Nginx definitions. No deployment was performed.
- Tests live in [tests](tests). Date handling uses Asia/Kuala_Lumpur.

## Roles

Admin manages accounts, configurable grants and security. Clerk and supervisor have office workflows according to their current grants. Workers access their assignments, actual work and own reports, plus separately granted fleet information. Guest access works only when login is optional and remains limited by configured grants. Administrative APIs still require an authenticated administrator.

Defaults are seeded by migrations; backend checks, ownership and current grants are authoritative. Do not use this description as an exhaustive permission matrix.

## Prerequisites and safe checks

Use Node 24, npm and the committed package-lock.json. PostgreSQL is not needed for these checks. From this repository in a clean verification terminal:

~~~powershell
npm ci
$env:NODE_ENV = 'production'
npm run build
Remove-Item Env:NODE_ENV
node --import tsx --test tests/transaction.test.ts
npm run test:recovery
npm run test:release-tools
npm run test:environment-tools
~~~

The build includes frontend/backend/test type checking, Vite assets and backend compilation. No lint script is configured. npm test requires an attested disposable integration target and must not be given a development/company URL.

On this workstation, if the npm launcher is unavailable, use:

~~~powershell
node D:/nodejs/node_modules/npm/bin/npm-cli.js run build
~~~

## Local manual testing

Follow [docs/environments.md](docs/environments.md). Manual testing still requires a separately approved, uniquely named disposable PostgreSQL database, private .env.manual and an interactive synthetic administrator. Automated integration verification used only generated disposable container data; no manual testing server/account was created. Never use the preserved .env target for fixture testing.

Legacy npm run dev, npm start, npm run migrate and npm run admin:create load the preserved .env. Do not use them for disposable manual testing. The environment guide provides explicit .env.manual command forms without changing those scripts. API port 3000 and frontend port 5173 must both be free; use http://localhost:5173 with the matching APP_ORIGIN.

There are no permanent test account credentials. Bootstrap a synthetic administrator interactively through the explicit .env.manual command only after the disposable database has been approved and initialized.

## Limitations and preserved later work

This baseline does not include the later operations dashboard, category-management/Insurance migration, 30-day reminder, finance advances, independent attendance/monthly processing, newer job date-time form or recovery-v2/protocol code. Those implementations and tests are preserved outside this worktree, not declared nonexistent or discarded.

Petty-cash funds, payroll, OT/lunch-work approval, attendance import/monthly approval/export, commercial quotation/invoice/PDF workflows and Stage 2.3 capture/broker deployment are not implemented here. Work sessions are job-linked actual work, not a general punch-card attendance system.

See [ROADMAP.md](ROADMAP.md), the [implementation plan](docs/company-implementation-plan.md), [VERIFICATION.md](VERIFICATION.md) and [ACCEPTANCE.md](ACCEPTANCE.md). Historical checks do not replace current integration/browser/human acceptance. Native Pi, physical-phone, network/certificate, off-device recovery and staff gates remain pending. Production/recovery restrictions are in [DEPLOYMENT.md](DEPLOYMENT.md) and [RECOVERY.md](RECOVERY.md).
