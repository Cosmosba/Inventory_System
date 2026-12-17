# Green Inventory — frontend

The web client for the Inventory System backend (`../server`). It is a single-page
application built with React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui,
TanStack Query, React Router, React Hook Form and Zod. Light theme only.

Built so far:

- **Stage 1, foundation:** sign-in, session handling, forced password change,
  permission-aware navigation, the application shell and the shared component set.
- **Stage 2, organisation management:** departments, locations and employees (list,
  search, filters, details, create and edit; employee status changes and department
  transfers).
- **Stage 3, asset management:** the asset register (search, filters, sorting),
  asset details, registration, editing, and retiring or disposing of assets.
- **Stage 4, assignments and returns:** the assignment list (status, employee, asset
  and date filters; sorting by assignment date), assignment details, assigning an
  available asset to an active employee, recording a return (with a confirmation
  step), and each asset's complete assignment history on its page.
- **Stage 5, dashboard:** inventory figures from `GET /api/reports/dashboard` (headline
  figures, asset breakdowns by status, condition, category and department, and
  assignment, maintenance, stock and purchasing summaries with an activity period),
  plus permission-aware quick actions.
- **Stage 6, stock and purchasing:** the stock register (search, category and
  stock-level filters), stock item details with the item's ledger, the movement ledger
  across all items, creating and editing items (with an optional opening balance),
  issues, returns, adjustments and disposals; the purchase register (search, status,
  vendor and date filters, sorting), creating and editing draft purchases (with a quick
  "add vendor"), confirming and cancelling, and receiving deliveries in one or more
  partial receipts into assets and stock.
- **Stage 7, maintenance:** the maintenance register (search, status and asset filters,
  sorting), maintenance record pages, reporting maintenance for an available asset,
  editing open records, starting work, resolving (with the asset's condition) and
  cancelling, and each asset's maintenance history on its page.
- **Stage 8, imports and reports:** the import register, uploading Excel workbooks
  (template download, validation review, confirmed import, reset and resume of
  interrupted imports, row results and failed-row CSV), the report catalogue, sixteen
  report pages with their filters, and CSV/Excel exports.
- **Stage 9, administration:** the user account register (search, status filter),
  account pages with their activity, creating an account for an existing active
  employee, password resets with a one-time temporary password, and activating and
  deactivating accounts; plus a final review of navigation and links across modules.

Every module in the navigation is available. The "planned module" mechanism remains for
future modules (see "Making a planned module available").

## Requirements

- Node.js 24 and npm.
- The backend running locally (by default on `http://127.0.0.1:5000`).
- The backend's `FRONTEND_ORIGIN` must equal the address the frontend is opened at.
  For `npm run dev` that is `http://localhost:5173`. The backend rejects state-changing
  requests (such as sign-in) from any other origin with 403.

## Commands

Run these from the `frontend/` folder.

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies. |
| `npm run dev` | Development server on http://localhost:5173, proxying `/api` to the backend. |
| `npm run build` | Type check, then production build into `dist/`. |
| `npm run preview` | Serve the built `dist/` on http://localhost:4173, with the same `/api` proxy. To sign in there, the backend's `FRONTEND_ORIGIN` must be `http://localhost:4173`. |
| `npm run typecheck` | TypeScript only, no output. |
| `npm run lint` | ESLint over the whole project. |
| `npm test` | Unit and component tests (Vitest). |

## Configuration

The app always calls the API with relative `/api/...` URLs, so it never holds a
backend address. During development Vite proxies `/api` to `VITE_DEV_BACKEND_URL`
(default `http://127.0.0.1:5000`). To change it, copy `.env.example` to `.env.local`.

**Production:** serve `dist/` and the API from the same site, for example behind a
reverse proxy that serves the static files and forwards `/api` to the backend. The
session cookie is `HttpOnly` and `SameSite=Strict`, so a frontend on a different
site than the API will not stay signed in. Unknown paths must fall back to
`index.html`, because routing happens in the browser.

## Architecture

```
src/
  app/                 Composition root: providers, router, guards, the signed-in layout, app-level pages
    providers/         QueryClient (global 401 / password-change handling), toasts, tooltips
    router/            Route table, route guards, route metadata (titles, breadcrumbs)
    layout/            AuthenticatedAppLayout: connects the session to the shell
    pages/             Access denied, not found, module not yet available, route error
  components/          Shared, feature-agnostic UI
    ui/                shadcn/ui primitives (generated; edit sparingly)
    forms/             Form fields wired to React Hook Form, password input, form error alert
    feedback/          Loading, error and empty states; record load state; confirmation dialog
    data-table/        Tables: paginated table panel, search box, row actions menu, pagination
    data-display/      Read-only record display (DetailList, StatusBadge)
    layout/            App shell, sidebar, header, breadcrumbs, page header, container, back link
  features/<feature>/  One folder per business area
    api/               Endpoint calls and query keys
    components/        Components used only by this feature
    hooks/             Queries and mutations
    pages/             Route-level screens
    schemas/           Zod schemas for forms, and form values → request body mapping
    formatting/        Display labels for the feature's values (e.g. employee statuses)
    rules/             Business rules mirrored from the backend (e.g. asset lifecycle)
    state/             Small client-side state, if the feature needs any
    types/             Types of this feature
    index.ts           Public entry point: the only file other code imports from
  hooks/               Hooks shared by several features
  lib/
    api/               HTTP client, ApiError, response envelope types
    permissions/       Permission names, permission checks, role labels
    forms/             Server field errors onto forms; blank text → omitted/null; changed-fields diff
    formatting/        Date and person-name formatting
    utilities/         Small single-purpose helpers (cn class-name merging)
  config/              App name, route paths, module registry
  styles/              globals.css: Tailwind setup and design tokens
tests/                 Vitest tests, mirroring the src/ layout
  support/             Test setup, fetch stub (mocked API), render helper, session fixtures
```

Feature folders only contain the subfolders they need.

### Organisation features

`features/departments`, `features/locations` and `features/employees` each own their
pages, API calls, schemas and components. They use each other's records in forms
(a department's manager is an employee; an employee has a department and a location),
so the pickers for those records live one level below them, in
`features/organisation-lookups`, which depends on none of them. This keeps the
features free of import cycles. That feature also owns the shared query roots and
`invalidateOrganisationData()`, which every organisation mutation calls, because the
three record types display each other's names and counts. It also refreshes the
asset data (`ORGANISATION_DEPENDENT_QUERY_ROOTS`), since assets show department,
location and employee names.

### Asset feature

`features/assets` owns the asset register and details pages. Its identifiers are kept
strictly apart, in forms, request bodies, tables and details:

- **Asset tag** (`assetTag`): the system identifier, generated by the backend when an
  asset is registered. The frontend has no input for it and never builds one.
- **Serial number** (`serialNumber`): the manufacturer's number. Optional and unique; a
  blank one is omitted (register) or sent as `null` (edit), never as `''`.
- **Asset name** (`name`): records imported from the Excel register hold their historical
  Computer Name here (e.g. `emP-LAP001`). It changes only when a user edits the name.

Lifecycle rules the backend enforces are mirrored in `rules/assetLifecycleRules.ts`, so
actions the backend would reject are not offered (it still checks every request).

### Assignment feature

`features/assignments` owns the assignment list and details pages, the assign and
return dialogs, and the assignment section of the asset page. It depends on the assets
feature (badges, labels, types); the assets feature does not depend on it. The asset
details page instead accepts a `renderAssignmentSection(asset, fallback)` prop, which the
app router fills with `AssetAssignmentSection`. That section shows the complete history
(`GET /api/assignments/asset/:assetId`), with Assign and Return. A user without
`assignments.view` gets the asset page's own recent history (the `fallback`).

- Assets are always assigned to an **employee**. The department shown with an assignment
  is the employee's department at that time, recorded by the backend. It is labelled
  as such and is never presented as the recipient.
- Assigning needs `assignments.assign` and `employees.view` (the employee picker), plus
  `assets.view` when the asset is chosen in the dialog. The pickers offer only
  Available assets and Active employees; the backend checks both again.
- A return records the condition and optional notes, then asks for confirmation. The
  backend sets the return time.
- "Overdue" is derived on the client: an open assignment whose `expectedReturnDate` has
  passed. There is no overdue filter.
- Every assignment change refreshes assignments, assets and locations (also after an
  error, since a conflict means the data shown is stale).

### Dashboard feature

`features/dashboard` shows one consolidated report, `GET /api/reports/dashboard`, which
requires `reports.view`. It makes no other report requests.

- Without `reports.view`, no report is requested: the page shows the user's account,
  the modules they can open and the shortcuts they may use.
- With it, every section of the report is shown, because the backend returns all of it
  to holders of `reports.view` ("View all reports and analytics"). A figure links to a
  list only when that module is built and the user may open it (the stock card links to
  the low-stock list, the purchasing card to confirmed orders, the maintenance card to
  reported and in-progress records).
- The period selector (`?period=30d|90d|year`) applies to the activity figures only
  (assignments made and returned, maintenance reported, orders dated); current-state
  figures ignore it, as the backend does.
- The breakdowns are bar lists in one hue, each bar a share of all registered assets,
  with the names and counts as text. No chart library is used.
- The report is cached for a minute and lives under the `reports` query root. Asset,
  assignment and organisation changes invalidate that root, so the dashboard is current
  when the user returns to it. There is no polling; **Refresh** refetches on request.
- A failed load shows an error with a retry, never zeros.

### Stock feature

`features/stock` covers consumable items counted by quantity (`/api/stock`).

- **Balances change only through movements.** The item form never sends
  `currentQuantity` and never sends the SKU on update (the backend does not accept
  either). A new item starts at 0; an opening balance entered on the create form is
  recorded afterwards as a positive adjustment (`POST /api/stock/:id/adjust`, reference
  "Opening balance"), and only for users with `stock.adjust`. If that second request
  fails, the user is told the item exists without the balance.
- Movements: issue (`stock.issue`), return (`stock.return`), adjust with a signed
  quantity and dispose (both `stock.adjust`). Adjustments and disposals have a review
  step; every movement dialog shows the balance after the change and blocks a second
  submission while one is in flight.
- The form stops an issue, disposal or negative adjustment that would take the shown
  balance below zero. The backend makes the final decision; its "Insufficient stock"
  conflict is shown in the dialog, and the item and ledger are reloaded after every
  attempt, successful or not.
- Stock level: **Out of stock** at 0, **Low stock** when a minimum is set and the balance
  is at or below it, otherwise **In stock**: the same rule as the backend's
  `lowStock` filter.
- The ledger (`/stock/movements`, and on each item's page) filters by item, movement
  type, employee and dates, newest or oldest first. Entries cannot be edited.
- Any stock change invalidates the `stock` and `reports` query roots.

### Purchasing feature

`features/purchasing` covers purchase orders (`/api/purchases`) and the vendors they
are placed with (`/api/vendors`).

- **Lifecycle:** Draft → Confirmed → Received, or Cancelled. A draft can be edited in
  full; a confirmed purchase only in its document reference and notes; received and
  cancelled purchases are read-only. Cancelling is offered only while nothing has been
  received. The actions offered follow the status and the user's permissions
  (`purchases.create`, `purchases.update`, `purchases.receive`).
- **Lines** are either an asset line (a serialized asset category) or a stock line (a
  stock item). Totals are computed in cents and shown for review; the backend computes
  the stored totals.
- **Receiving** (`POST /api/purchases/:id/receive`) records what arrived for one or more
  lines; the rest stays outstanding and can be received later. Asset lines may carry one
  serial number per unit (blank lines are not sent). The page has a review step and sends
  exactly one request per confirmation. Afterwards the purchase, stock, asset and report
  query roots are refreshed.
- Each asset unit received becomes an asset with a generated tag, status Available,
  condition New and the line's unit cost; each stock line adds a "Purchase receipt"
  movement. The purchase page lists every receipt.
- A vendor can be added from the purchase form (`vendors.create`); there is no vendor
  management screen.

### Maintenance feature

`features/maintenance` covers maintenance records (`/api/maintenance`).

- **Workflow:** Reported → In progress → Resolved, or Cancelled while open. Opening a
  record makes the asset Under maintenance; resolving and cancelling make it Available
  again (resolving can also set its condition). Closed records cannot be changed or
  reopened. The asset's status is changed only by these maintenance endpoints, never by
  an asset update.
- **Eligibility:** only Available assets can be sent for maintenance, so the asset picker
  lists Available assets only, and the asset page offers "Report maintenance" only for an
  Available asset (with the reason otherwise). The backend still decides; its 409 is
  shown on the asset field.
- **Permissions:** `maintenance.view` (register, records, asset history),
  `maintenance.create` (report; picking the asset also needs `assets.view`),
  `maintenance.update` (edit, start work) and `maintenance.close` (resolve, cancel).
  Choosing the responsible user needs `users.view`, because the only user list is
  `GET /api/users`; without it the field is not offered and is never sent.
- **What is recorded:** the problem (fixed once reported), the reported date (not in the
  future), the work performed, the repair cost (no currency; at most 99,999,999.99),
  the technician (free text), the responsible user and notes. The started and resolved
  dates are set by the backend. There is no maintenance type, expected completion date
  or service-provider link.
- **Changes are minimal:** edits, resolutions and cancellations start from the record's
  current values and send only what changed, because the backend replaces any field it
  receives (notes are not appended).
- **Actual results:** the resolve and cancel responses describe the asset before the
  change, so the record is read again afterwards and the page and message show the
  asset's real status and condition.
- Every maintenance change refreshes the maintenance, asset and report data. Asset
  changes refresh the maintenance data, which shows the asset's name and condition.
- The asset picker (`AssetCombobox`) belongs to the assets feature and is shared with
  the assignments feature.

### Conventions

- File names say what the file contains: `authApi.ts`, `useLogin.ts`, `permissionChecks.ts`,
  `LoginForm.tsx`. Do not add files named `utils.ts`, `helpers.ts`, `common.ts` or similar.
- Components and pages use PascalCase file names, one main component per file.
  Hooks start with `use`. Types live in `*.types.ts` files.
- Import a feature only through its `index.ts`. ESLint forbids `@/features/<name>/<anything>`
  from outside the feature.
- Use the `@/` alias for imports across folders.
- Barrels (`index.ts`) are small and list only what other code needs.

### Lists, forms and server data

- **Lists** are paginated, searched and filtered by the backend. Search text, filters
  and page live in the URL (`hooks/useListQueryState.ts`), so reloads, back/forward
  and shared links keep the view; changing the search or a filter returns to page 1.
  Lists the backend can sort keep `sortBy`/`sortOrder` in the URL too
  (`hooks/useListSortState.ts`, written through the list state's `setListParams` so
  quick successive changes never overwrite each other).
  Typing in `TableSearchInput` is debounced (300 ms). `PaginatedDataTable` renders the
  loading, error, empty and past-the-last-page states.
- **Pickers** for related records (`DepartmentCombobox`, `LocationCombobox`,
  `EmployeeCombobox`, `AssetCombobox`, `AssetCategoryCombobox`, `StockItemCombobox`, the vendor pickers) search the backend while open and always store the record's
  internal id, never its name or an optional number.
- **Forms** use React Hook Form with a Zod schema that mirrors the backend's validation.
  Server validation errors (`errors` by field) are shown on the matching fields; other
  errors (409 conflicts, 404, connectivity) are shown at the top of the form.
- **Request bodies:** optional text left empty is omitted on create and sent as `null`
  on update (`lib/forms/blankValueNormalization.ts`); an empty string is never sent.
  Updates send only the fields that changed, so untouched fields and relationships are
  never overwritten.
- **Permissions** decide which actions are shown (`usePermissions().can(...)`), each
  checked against the backend permission of the endpoint it calls.

### Where things go

- **A new screen for an existing module:** `features/<module>/pages/`, routed from `app/router/appRouter.tsx`.
- **A new API call:** `features/<module>/api/<module>Api.ts`, using `apiClient` from `@/lib/api/apiClient`.
  Add its query keys next to it and wrap it in a hook under `hooks/`.
- **A component used by more than one feature:** `components/` (pick the matching subfolder).
- **A component used by one feature only:** `features/<module>/components/`.

### Making a planned module available

1. Build the feature under `src/features/<module>/` and export its pages from `index.ts`.
2. In `src/config/moduleRegistry.ts`, change the module's `status` from `'planned'` to `'available'`.
3. In `src/app/router/appRouter.tsx`, add the module's routes to `MODULE_ROUTES`: an index
   route for the main page and any record pages (e.g. `:employeeId`), with a `handle.title`
   for their breadcrumb. The module's permission guard covers all of them. The router
   throws on start-up if a module is marked available without routes.
4. Add links to record pages with `RECORD_PATHS` (`config/routePaths.ts`).

## Authentication

- The backend issues an `HttpOnly` session cookie. The frontend never reads it and
  never stores passwords, session ids or tokens in `localStorage` or `sessionStorage`.
  Requests are sent with `credentials: 'same-origin'`.
- The current session comes from `GET /api/auth/me` (`features/auth/hooks/useCurrentUserSession.ts`).
  A 401 from that call means "signed out", not an error. Restoring the session after a
  page refresh is simply this call succeeding.
- Sign-in: `POST /api/auth/login`, then `/me` is fetched to load roles and permissions.
- Sign-out: `POST /api/auth/logout`. All cached server data is then removed.
- Password change: `POST /api/auth/change-password`. When `mustChangePassword` is set,
  every signed-in route redirects to `/change-password` until the password is changed.
- Expired sessions: any 401 from a data request, or `/me` reporting no session where
  there was one, removes cached data and sends the user to sign in with a notice.
  This is handled once, in `app/providers/appQueryClient.ts` and `features/auth/state/sessionCache.ts`.
  A `403` with code `PASSWORD_CHANGE_REQUIRED` re-checks the session, which leads to the password change screen.
- After sign-in the user returns to the page they first asked for (`features/auth/state/returnPath.ts`
  accepts only paths inside the app).

## Authorization

- Permission names mirror the backend exactly (`lib/permissions/permissionNames.ts`).
- `usePermissions()` returns `can(permission)` and `meets(requirement)`.
- Each module in `config/moduleRegistry.ts` declares the permission it needs.
  The sidebar and the dashboard show only modules the user can open, and
  `RequireModuleAccess` shows "Access denied" for a module opened by URL without permission.
- Actions inside a module are shown only with their own permission (e.g. `employees.transfer`).
- The frontend hides what a user cannot use; the backend still enforces every permission.

## Design system

- Tokens are CSS variables in `src/styles/globals.css` (colours in OKLCH, a deep green primary,
  a light grey canvas, success/warning/destructive colours, card and raised shadows).
- Typeface: Inter Variable, bundled with the app (no external font requests).
- Use the shadcn components in `components/ui` and the shared components built on them;
  avoid one-off colours and use the token classes (`bg-primary`, `text-muted-foreground`, `bg-canvas`).
- Toasts: `toast()` from `sonner`. Confirmation of destructive actions: `ConfirmationDialog`.

### Imports feature

`features/imports` covers `/api/imports`: `/imports` (register), `/imports/new` (upload)
and `/imports/:batchId` (one batch).

- **Types:** serialized assets, stock items, employees, departments, locations, asset
  categories and vendors. Each upload page shows the template's columns and downloads the
  backend's own template (`GET /imports/template/:category`).
- **Upload:** `.xlsx` only, 100 bytes to 10 MB, at most 1,000 data rows. The size and
  extension are checked before sending; the backend checks again, and its refusal (413,
  415, 422 with its code) is shown on the file field. A second press of the button sends
  nothing. Uploading stores a PENDING batch and nothing is imported.
- **Validation:** the page checks the rows straight after uploading (`POST …/validate`)
  and shows the counts, column problems and every row's errors and warnings, with the
  values exactly as uploaded. Rows cannot be corrected: a corrected workbook is uploaded
  as a new batch. Validation results are not stored by the backend; they last for the
  browser session ("Check again" repeats it).
- **Import:** offered for a PENDING batch only after a validation on this page has
  passed, because the backend does not require one. It always asks for confirmation.
  The request runs until the import ends, is never repeated automatically, and a lost
  answer is reported as "could not be confirmed": the batch is read again and nothing is
  offered until its status is known.
- **Recovery:** a FAILED batch with attempts left (3 in all) can be reset ("Reset failed
  rows for retry") and then imported again; an IN_PROGRESS batch whose lease has expired
  can be resumed. Completed batches are final. No batch can be edited, cancelled or
  deleted: every batch stays in the history.
- **Permissions:** `imports.view` (register, batches, rows, templates, error CSV) and
  `imports.execute` (upload, validate, import, reset, resume).

### Reports feature

`features/reports` covers `/api/reports`: `/reports` (catalogue) and `/reports/:reportId`.

- **Reports:** the catalogue (`reports/catalogue/reportCatalogue.ts`) lists every
  report the backend offers: asset summary, assets by category, department and location,
  expiring warranties, asset value, asset lifecycle, assignment activity, maintenance
  summary and workload, stock summary and movements, purchase summary, outstanding
  purchases and purchases by vendor, plus the asset inventory, which is an export only.
  Each page states what the figures cover (from the backend's own definitions).
- **Filters:** only those the endpoint accepts, kept in the URL under the backend's
  parameter names. Values the backend would refuse are ignored. A filter whose options
  need another permission (for example the vendor picker needs `vendors.view`) is not
  offered, and its URL value is not sent.
- **Exports:** `GET /api/reports/exports/:type?format=csv|xlsx` with the report's
  filters. One export at a time; the file keeps the backend's name (`Content-Disposition`),
  or the report name when none is given; the temporary object URL is released. Refusals
  are explained and never retried automatically: too many rows (400
  `EXPORT_LIMIT_EXCEEDED`: 50,000 for CSV, 20,000 for Excel; nothing is cut short), a busy
  server (503 `EXPORT_CONCURRENCY_LIMIT`, with its Retry-After), no permission (403),
  rejected filters (400) and a download cut off part-way (no file is saved).
- **Permissions:** `reports.view` for the pages, `reports.export` for the files. Figures
  link to filtered module lists only when the user may open that module.
- The dashboard links each section to its report, and offers "New import" to users
  with `imports.execute`. Its figures are unchanged.

### User accounts feature

`features/users` covers `/api/users`: `/administration/users` (register),
`/administration/users/new` (create) and `/administration/users/:userId` (one account).

- **Register:** search (username, email, employee name), an Active/Deactivated filter
  and pages of 20, newest first (the backend offers no sorting). Each account shows its
  employee, role, status, whether it still has a temporary password, and its last sign-in.
- **Account page:** account details, the employee it belongs to, its role, and its latest
  activity (up to 20 audit entries). Actions appear only with their own permission:
  "Reset password" (`users.reset_password`), "Deactivate account" (`users.deactivate`) and
  "Activate account" (`users.activate`), each after a confirmation that explains what
  happens. Your own account offers neither reset nor deactivation (both would sign you
  out); it points to Change password instead.
- **Creating an account** (`users.create` and `employees.view`): choose an existing,
  active employee (employees are never created here), then the username, the email
  (suggested from the employee record) and the role. The employee's record is checked
  first: an employee who is not active, or already has an account, cannot be chosen and
  the page links to their account. An employee page offers "Create user account" for an
  active employee without one, and links an existing account to its page.
- **Roles:** shown by name. IT Staff is the only role the backend lets an administrator
  assign, so it is the only choice, and roles cannot be changed after creation (the
  backend offers no endpoint for either). Access in the frontend is decided only by
  permissions, never by role names.
- **Temporary passwords** (create and reset) are shown once, from the backend's
  successful response only, with a copy button and guidance on sharing them securely.
  They are never written to browser storage, a URL, query data or the console. They live
  only in the in-memory result of the request (`gcTime: 0`) while the screen shows them
  and are discarded by "Done". Leaving the page asks first, and closing or reloading the
  tab triggers the browser's warning. Escape does not close the password dialog.
- **Uncertain results:** if a create or reset gets no definite answer (connection lost, a
  gateway error, an unexpected server failure), it is not repeated automatically. For a
  create, the page locks the form and offers "Check whether the account was created",
  which reloads the employee's record: if the account exists, its password is lost and
  the page links to the account to reset it; otherwise the form can be sent again.

## Known backend limitations

These are current backend capabilities, reflected as-is in the interface:

- Departments and locations have no delete, deactivate or archive operation. The
  interface offers viewing, creating and editing only.
- Employees have no delete operation; their status is changed instead.
- An employee's department is changed only by a transfer (`POST /api/employees/:id/transfer`),
  which records the history; the employee update endpoint does not accept a department.
- Employees have no manager field. Managers exist for departments (`managerEmployeeId`).
- The department, location and employee lists offer no sorting; they are ordered by name
  (employees by last name, then first name).
- There are no lookup endpoints; pickers use the list endpoints with `search`.
- Assets have no delete operation. Retire (from Available) and dispose (from Available
  or Retired) change the status and keep the record; retired and disposed assets can
  no longer be edited.
- There is no separate Computer Name field on assets; historical computer names are
  held in the asset name.
- The asset list has no condition filter (condition can be sorted on), and no filter
  by assigned employee.
- Asset details include only the five most recent completed assignments; the asset page
  loads the complete history from `/api/assignments/asset/:assetId` (not paginated).
- While an asset is assigned, its department and location are those of the assignment,
  so the asset form shows them read-only.
- Assignments are made to employees only; there is no assignment to a department.
- The assignment list has no text search and sorts by assignment date only. Its filters
  are status (active or returned), employee, asset and a range of assignment dates.
- The return date cannot be entered: the backend records the time of the request.
- Assignments cannot be edited, cancelled or deleted once recorded.
- The dashboard report has no overdue-assignment count, no assets-by-location breakdown
  and no recent activity; there is no audit-log endpoint. These are not shown.
- Report date filters are UTC days; the period ends on the user's local date.
- Average maintenance resolution is measured in whole days (dates without times).
- All report sections need only `reports.view`, whatever the user's module permissions.
- The backend records no currency for purchase costs; amounts are shown without one.
- Stock items cannot be created with a quantity; the opening balance is a separate
  adjustment, so it needs `stock.adjust` and can fail on its own.
- The stock list has no sorting (ordered by name). Disposal uses the `stock.adjust`
  permission; there is no separate disposal permission.
- Returns are not matched against earlier issues, and an issue does not check the
  employee's status. The interface offers only active employees for issues.
- Ledger entries do not say which purchase or receipt they came from; a receipt's
  movement is shown as "From a purchase receipt".
- Stock and purchase date filters compare UTC days.
- Assets record only their `purchaseItemId`: there is no filter of assets by purchase or
  receipt. The purchase page links to an asset register search instead.
- A purchase can be saved with an asset category that has no tag prefix; the backend
  rejects it only when the line is received. The purchase page warns about such lines.
- A serial number that already exists makes the receipt fail with a general server
  error (500), not a conflict naming the serial number; the receive page shows the
  general error and the entered lines stay in place for correction.
- Vendors can be listed and created only; vendor editing and deactivation are not used.
- Maintenance records have no type, expected completion date or service-provider (vendor)
  link; the technician is free text.
- The maintenance status filter takes one status: there is no "open" (Reported or In
  progress) filter, and no date filter. Sorting by started or resolved date, newest
  first, lists records without that date first.
- The responsible user can be chosen only by users with `users.view` (administrators);
  IT staff can see who is responsible but not change it.
- The problem description and reported date cannot be corrected after reporting.
- The started and resolved dates are the server's UTC date, not the user's local date.
- Executing an import does not require a passing validation; rows never validated lose
  their category, department and location links. The interface therefore requires one.
- Validation results are not stored, and abandoned PENDING batches cannot be cancelled or
  deleted. Batches that completed with errors cannot be retried: their failed rows are
  uploaded again as a new batch. Imports only create records; they never update them.
- Import batch responses include the execution lease token; the interface ignores it.
- The import register's upload-date filter compares timestamps; the interface sends the
  start and end of the chosen local days.
- Export limits are answered with 400 (not 413) and a busy export server with 503 (not
  429). Export file names use the UTC date.
- Outstanding purchases accept but ignore dates, so the page offers none. Purchases by
  vendor count every status, drafts and cancelled orders included. The asset value
  includes retired and disposed assets.
- Exports need only `reports.export`, whatever the user's module permissions. The asset
  lifecycle has no export.
- User account list and details do not include the employee's id or employee number, so
  an account cannot link to its employee page (the employee page links to the account).
- Roles cannot be changed after an account is created, only IT Staff can be assigned,
  and there is no endpoint that lists roles (the choice mirrors the backend's constant).
- The backend allows resetting or deactivating your own account; the interface does not
  offer either. Activate and deactivate return only a message, so the account is reloaded.
- Duplicate-account conflicts (409) have no error code; the interface matches their
  messages to show them on the right field.
- Account activity names the person who made a change only when it was you; the backend
  sends other users' ids, not their names.

## Testing

- `npm test` runs unit tests (Node) and component tests (jsdom, opted into per file with
  `// @vitest-environment jsdom`).
- Component tests replace `fetch` with `tests/support/apiFetchStub.ts`. They check the
  frontend against the documented API contract with **mocked** responses; they are not
  integration tests against the real backend.
- The browser checks used during development (outside this repository) are likewise
  run against a mocked `/api`; only their signed-out checks reach the real backend.

## Tooling notes

- TypeScript is pinned to 6.0 because `typescript-eslint` does not support newer versions yet.
- shadcn components are added with `npx shadcn@latest add <name>`. The generated files
  import `cn` from `"cn"`; change that to `@/lib/utilities/classNames`.
- Production builds split vendor code into separate chunks (`vite.config.ts`).
