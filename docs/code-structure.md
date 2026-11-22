# Code structure and testing

The backend and frontend are organized by feature. This refactor keeps the existing API URLs, database schema, permissions, and startup commands.

## Backend

```text
backend/src/
  config/
    environment.ts          Environment validation and application configuration
  database/
    pool.ts                 PostgreSQL connection pool
    migrate.ts              Migration implementation
  app/
    create-app.ts           Express application factory; does not start a server
    server.ts               HTTP listener, scheduled reminders, shutdown handling
    start.ts                Container startup and migration sequence
    register-routes.ts      Feature route registration
    middleware/
      session.ts            Session cookies and CSRF protection
      error-handler.ts      Consistent API error responses
    modules/
      auth/                 Session identity, login/logout, workspace access
      admin/                Accounts, roles, security settings, audit viewing
      workers/              Worker directory and account linkage
      jobs/                 Planning, assignments, reservations
      vehicles/
      vehicle-types/        Configurable type catalogue and capacity rules
      documents/
      reminders/
      maintenance/
      repairs/
      breakdowns/
      work/
      reports/
  shared/
    access.ts               Shared identity types and HTTP errors
    audit.ts                Audit event persistence
    transaction.ts          Shared transaction helper
  cli/
    create-admin.ts         Interactive administrator bootstrap
```

Feature modules use the files they need:

- `index.ts` exposes the feature's public functions and types.
- `*.routes.ts` handles HTTP requests and coordinates feature actions.
- `*.schemas.ts` contains request validation.
- `*.service.ts` contains extracted domain helpers and services.
- `*.types.ts` contains feature types and dependency contracts.
- `*.queries.ts` holds shared SQL projections; parameterized queries also remain beside their route or service operations.
- `*.constants.ts` holds feature constants.

Transaction boundaries, authorization checks, advisory locks, and audit ordering are preserved. Read those comments before changing planning or administrative mutations.

The root `index.ts`, `start.ts`, `migrate.ts`, and `create-admin.ts` remain small compatibility entry points. Existing npm commands, Docker commands, and deployment scripts continue using those paths.

## Frontend

```text
frontend/src/
  main.tsx                  React mount only
  app/
    App.tsx                 Session state and page coordination
    navigation.ts           Permission-based navigation and page descriptions
    routes.ts               Page paths, record addresses and route access checks
    hooks/useAppRoute.ts    Browser history and Back/Forward synchronization
    types.ts                Application shell types
    components/
      Brand.tsx
      WorkspaceLayout.tsx   Sidebar, header, page heading, footer
    styles/global.css
  modules/
    auth/                   Sign-in screen
    account/
    admin/                  Users, permissions, security, audit screens
    overview/
    staff/                  Combined worker profiles and login account management
    workers/
    jobs/
      Jobs.tsx              Job list and selected-job view
      components/
        JobForm.tsx
        JobDateField.tsx
        JobHistory.tsx
        ResourcePicker.tsx
        ResourceListbox.tsx
        ResourceSearch.tsx
      jobs.types.ts
      jobs.utils.ts
      job-dates.ts
      jobs.css
      index.ts
    vehicles/
    vehicle-types/          Separate catalogue list/form, screen coordination and catalogue hook
    documents/
    reminders/
    maintenance/
    repairs/
    breakdowns/
    work/
    reports/
  shared/
    access/permission-groups.ts  Feature categories shared by Account and Permissions
    api/client.ts           Fetch, CSRF token, API error types
    api/errors.ts           Common API error text
    styles/maintenance.css  Styles shared by maintenance, repair, breakdown views
```

Feature components, forms, history panels, types, helpers, hooks, and styles live with their feature. Use a module's public entry point when one is provided; use direct relative imports inside that module to avoid circular barrel imports. Put code in `shared` only when multiple features need it.

## Commands

```sh
npm run format
npm run format:check
npm run build
node --import tsx --test tests/transaction.test.ts tests/job-dates.test.ts
node scripts/test-integration.mjs --disposable
```

Prettier is a development dependency. `format` and `format:check` cover backend and frontend source. The build checks TypeScript and compiles both applications.

The integration runner creates a fresh, uniquely named Docker database, runs the application and tooling suites, builds the application, then cleans up its owned resources. It preserves the existing `.env` and configured database. See [environments.md](environments.md) for environment and startup details. Do not run fixture tests against an existing company database.

For ordinary manual testing, the existing `npm run dev` command still serves the app at `http://localhost:5173` and the API at port 3000. It loads the existing `.env`; use your intended development environment. This refactor does not create test accounts, apply migrations to the configured database, or deploy the application.

## Refactor verification — 15 November 2026

- TypeScript, frontend production build, and backend compilation passed.
- `format:check` passed for all backend and frontend source.
- Disposable integration run: 170 application tests and 19 tooling tests passed; its owned database resources were cleaned up.
- Browser checks with a mock API passed for sign-in/sign-out, all 19 navigation pages, account editing, the worker form, and job creation/draft/error flows.
- Desktop, 390 px, and 320 px job layouts and calendar interactions passed browser checks. These are viewport checks, not physical-phone acceptance.
- The existing local API and frontend health endpoints both returned HTTP 200 after the refactor.

Vehicle-type administration and migration 012 are documented in [vehicle-types.md](vehicle-types.md).
The vehicle register has a dedicated header, fleet summary cards and scoped register styles. `GET /api/vehicles/summary` requires the same workspace/vehicle-read access as the list. Total vehicles includes archived records; Available and In operation count only active records with `available` and `working` status. These fleet-wide totals remain independent of the current search, filters and page, and reload when returning to the register. A failed summary request shows unavailable values with a retry control.
Scrollable worker/vehicle selections, additional vehicle lists, Others choices and migration 015 are documented in [job-selections.md](job-selections.md).

## Staff management

The **Staff** page has one paginated table and one add/edit form, with no separate profile or account tabs. Linked work and sign-in records appear once; unlinked workers and account-only office staff are also included. Administrators can manage all four account roles; supervisors can manage clerks and workers; clerks can manage workers. Workers and guests cannot manage staff. Unlinked worker profiles are treated as workers. Staff rows, role choices and existing sign-in choices follow this scope. Live search matches name, staff code or username; role/status filters and sortable columns operate on the server before pagination. The result count, page size and Previous/Next controls sit above the table, matching the Vehicle register. The table scrolls within its panel on small screens.

The Staff register uses a green summary/header design with code-native icons. `GET /api/staff/summary` shares the list's authorization and merged-person query: Total Staff counts visible people once, Active follows the staff record's active flag, and Sign-in Enabled counts active linked or standalone accounts. These totals cover the manager's allowed roles and remain independent of search, filters and pagination. Totals reload when returning from the form; a summary failure shows unavailable values and a retry button while the table remains usable.

The combined list uses `GET /api/staff`; `POST /api/staff` and `PUT /api/staff/:key` save work details and sign-in details in one transaction. The form can add staff without sign-in, create sign-in details, or link an existing unlinked account. Deactivating staff also disables their sign-in. Legacy `/api/staff/accounts` operations remain available and require authenticated workspace access. Administrators need `users.manage`; supervisors and clerks need `workers.manage`. Profile changes need `workers.manage` for every manager. `/api/admin/*` remains administrator-only, including role permissions and company security settings. Both the account's current role and the requested role are checked on updates, password resets and activation changes. Profile edits also check the existing and proposed account links, including unlinking, so a manager cannot take over a higher-role profile.

Workers may exist without logins and can be linked to an existing account, or an authorized manager can use **Create login** on an active worker. The account and link are committed in one audited transaction, with worker-version checks and fresh authorization under the existing administrator/worker locks. Staff account changes share the administrator transaction lock, audit service, session invalidation and final-active-administrator protection with the admin endpoints. No schema migration or automatic conversion of existing records is needed.

## Page addresses

Documents have one workflow under `/documents/:vehicleId/:documentType`, with `/add`, `/correct` and `/renew` form routes. The identity uses vehicle plus type so missing required documents can be opened before a term exists. The Documents register's Open action selects that exact type; add, correction, renewal, applicability and history remain in the Documents module and reuse the existing versioned/authorized APIs. Vehicle overview shows a read-only document summary; `/vehicles/:id/documents` is its read-only Documents tab, whose Open actions lead to the same canonical detail page. Maintenance, repairs and breakdowns follow the same ownership pattern described below.

The document detail design lives in `modules/documents/document-detail.css`, scoped to the detail page. It uses a vehicle identity banner, status-coloured document cards, aligned term facts, inline applicability controls and responsive actions. Decorative icons are native SVGs. The header breadcrumb receives only the vehicle registration loaded through the authorized detail request.

Document add, correction and renewal forms share `modules/documents/document-form.css` and native SVG decorations. `DocumentDateField` presents editable `dd/mm/yyyy` values and opens the native calendar from either the field or its calendar button. `document-form-dates.ts` validates real calendar dates and converts to the existing `YYYY-MM-DD` API values without time-zone conversion. Required or invalid dates block submission and show a field error; save conflicts and other API failures preserve entered values.

The Documents register has a dedicated illustrated header, four summary cards, a single desktop filter row, and a green sortable table with mobile cards. `GET /api/documents/summary?archived=active|archived|all` uses the same workspace, vehicle-read and document-read checks as the register. Totals follow only the vehicle archive scope, independently of search, document-type/status filters and pagination. Total Documents counts document entries, including missing, unconfigured and non-applicable entries. Valid means more than 14 days remaining; Expiring Soon includes today through 14 days; Missing counts required entries without a current term. Summary and register queries share the same status expression and Malaysia business date. A failed summary shows unavailable values with an independent retry button. No schema migration is needed.

Document search, type/date-status/archive filters, sorting and pagination are stored in the register URL. A validated `returnTo` carries either that filtered register or the originating vehicle's Documents tab through detail/form refreshes and sign-in. Back from a document form returns to its details; Back from details returns to its originating context. Direct document links default to the Documents register. Return destinations reject external URLs and unrelated pages, and deep-link read/write permissions mirror the controls.

Maintenance keeps its own `/maintenance/:id` details, `/maintenance/new` creation and correction/void routes. **Breakdowns & Repairs** is one sidebar entry under `/breakdowns`, with `/breakdowns/new` for reports and `/breakdowns/:id` for the complete case. Workers and supervisors can report job-site, office or yard issues using their own signed-in identity. The immutable report records the vehicle, occurred/submitted time, location, issue and reporter. Office users with the relevant grants arrange a repair from the report, then add notes, start work and record completion within that same case. Repair actions use `/breakdowns/:id/repair/edit`, `/notes`, `/start`, `/complete` and `/cancel`. Repair completion preserves vehicle status; **Review vehicle availability** opens the existing vehicle controls for an explicit office check.

Breakdown locations accept typed site text, a complete GPS coordinate pair, or both. The Location group requires at least one option; partial coordinates remain invalid even when text is supplied. GPS is requested only after clicking **Use my location**, and it preserves typed site text. Coordinates can also be entered manually. Migration `017_breakdown_location.sql` relaxes the original site-text constraint and adds an explicit location requirement while preserving coordinate-range/pair checks and immutable submitted content. GPS-only reports retain an empty site string, display their coordinates in the case register, and include GPS in prepared sharing text. Existing reports are not rewritten.

`GET /api/breakdown-cases` combines visible reports with authorized existing repair records that do not already have a visible report. It returns one row per report, derived case stages, server-side search/date/stage/vehicle filters and pagination. Stages follow the linked repair: Reported, Awaiting repair, Under repair, Completed, Dismissed or Repair cancelled. No existing records are converted or deleted, and no database migration is required. The existing versioned mutation APIs, transaction locks, report/repair histories and maintenance links remain in use.

Workers follow only their own reported cases in the combined register. `GET /api/breakdowns/:id/repair-progress` verifies report ownership/all access before returning that linked repair's work details and paginated progress notes. This does not grant general vehicle or repair access. Old worker/guest repair-read grants do not qualify as office access to the combined register. Office visibility requires the existing repair/vehicle read grants plus a signed-in office role, or explicit breakdown-all access. Existing API permission contracts remain available; role permissions are not automatically rewritten. Submit-only users and guests retain reference-only confirmations in the combined UI.

Existing office repair detail links under `/repairs/:id` remain accessible from the combined register; old repair list/create addresses lead to the combined workflow. Vehicle overview now has Maintenance and one **Breakdowns & Repairs** summary. `/vehicles/:id/breakdowns` is the paginated combined tab; the old `/vehicles/:id/repairs` tab redirects there. Search, filters and page remain in the register URL, and validated `returnTo` paths preserve the originating register or Vehicle tab through actions, refresh and sign-in. Form cancellation returns to the case; case Back returns to its origin. Voided maintenance, closed repairs and archived vehicles retain their safeguards.

Workspace navigation uses real paths, including `/overview`, `/vehicles`, `/documents`, `/jobs`, `/work`, `/staff`, `/reports`, `/my-report`, `/notifications` and the administrative pages. The root address resolves to `/overview`. Sidebar links support copying their address or opening a new tab.

Staff uses `/staff` for the register, `/staff/new` for creation, and `/staff/:id/edit` for editing (the record key is URL-encoded). Opening a form adds a browser-history entry; Back returns to the register with its current search, filters and page. Edit links reload current data through `GET /api/staff/:key`, using the same visibility scope as the register; missing or inaccessible records do not open a blank form. Save, Cancel and Back to staff return to `/staff`, including when a form was opened directly or refreshed.

Sign-in uses `/login`. When sign-in is required for a workspace address, the login URL keeps a validated `returnTo` path, including detail pages and Staff tabs. Successful sign-in replaces that address with the requested page if the account has access, or `/overview` otherwise. External, unknown and nested login destinations are rejected. Optional sign-in supports Back/Forward and returning as a guest; explicit sign-out clears the protected destination.

Sign-in offers **Remember me for 30 days**, unchecked by default. Selecting it persists the session cookie and server-side login for up to 30 days from sign-in, including across browser restarts. Activity does not extend that deadline. Without it, the existing eight-hour session lifetime applies. Sign-out, account disablement, role changes and password resets continue to invalidate sessions. No passwords or authentication tokens are stored in browser local storage, and no database migration is required.

Account opens from the avatar/name link in the header; Notifications opens from the bell beside it. Both retain their `/account` and `/notifications` addresses and are omitted from the sidebar. Account displays granted permissions in the same feature categories as the role Permissions page.

The Audit log owns its paginated loading in the admin module. Its table supports sorting by date/time, account, action and target, page sizes from 5 to 100, and expandable change details; phones use activity cards. Paginated `/api/admin/audit` requests return `{ items, total, page, pageSize }` and include events beyond the previous 200-row window. Requests without query parameters retain the original latest-200 array response. Both modes require authenticated administrator audit access.

Vehicle records use `/vehicles/:id`, creation uses `/vehicles/new`, and the type list uses `/vehicles/types`. Type creation uses `/vehicles/types/new` and editing uses `/vehicles/types/:code/edit`; all type screens retain administrator/settings permission checks. Jobs use `/jobs/:id` and `/jobs/new`. Work-session and breakdown links include their record IDs. The Staff account tab uses `/staff/accounts`. Browser Back/Forward and refresh restore the addressed screen; a required login preserves the requested address. Unknown addresses show a not-found page. Deep links use the same permissions as navigation, and server API authorization remains authoritative.

Vite's SPA fallback serves development paths; the existing Nginx `try_files` fallback serves production paths. API requests continue using absolute `/api/...` URLs.

The Permissions page uses one role selector, a role summary and grouped permission cards. Administrator permissions are fixed. Other roles keep independent unsaved selections while switching between roles. Reset to default selects the grants seeded by the application migrations; only Save changes writes them to the selected role through the existing administrator-only API. Reading the defaults never changes configured grants.
