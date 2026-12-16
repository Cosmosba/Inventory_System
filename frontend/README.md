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

The other modules (assignments, stock and so on) are registered and reachable, but
are shown as **Planned** until they are built. No placeholder data is shown.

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
  `EmployeeCombobox`, `AssetCategoryCombobox`) search the backend while open and always store the record's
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
- Asset details include only the five most recent completed assignments.
- Assignment and return (`/api/assignments`) belong to the Assignments module. While an
  asset is assigned, its department and location are those of the assignment, so the
  asset form shows them read-only.
- The backend records no currency for purchase costs; amounts are shown without one.

## Testing

- `npm test` runs unit tests (Node) and component tests (jsdom, opted into per file with
  `// @vitest-environment jsdom`).
- Component tests replace `fetch` with `tests/support/apiFetchStub.ts`. They check the
  frontend against the documented API contract with **mocked** responses; they are not
  integration tests against the real backend.

## Tooling notes

- TypeScript is pinned to 6.0 because `typescript-eslint` does not support newer versions yet.
- shadcn components are added with `npx shadcn@latest add <name>`. The generated files
  import `cn` from `"cn"`; change that to `@/lib/utilities/classNames`.
- Production builds split vendor code into separate chunks (`vite.config.ts`).
