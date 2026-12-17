import type { CurrentUserSession } from '@/features/auth/types/auth.types'
import { ALL_PERMISSION_NAMES } from '@/lib/permissions/permissionNames'

/** Sessions shaped like GET /api/auth/me for each kind of user. Fixtures only: no real accounts. */

function sessionWith(roles: string[], permissions: readonly string[]): CurrentUserSession {
  return {
    user: {
      id: 'user-fixture',
      username: 'fixture.user',
      email: 'fixture.user@example.org',
      isActive: true,
      mustChangePassword: false,
      employeeId: null,
    },
    roles,
    permissions: [...permissions],
  }
}

export const ADMIN_SESSION = sessionWith(['ADMIN'], ALL_PERMISSION_NAMES)

/** IT_STAFF holds every operational permission, i.e. all but users.* (server/src/config/rbacDefinitions.ts). */
export const IT_STAFF_SESSION = sessionWith(
  ['IT_STAFF'],
  ALL_PERMISSION_NAMES.filter((permission) => !permission.startsWith('users.')),
)

/** A hypothetical read-only user: can open the organisation modules but change nothing. */
export const ORGANISATION_VIEWER_SESSION = sessionWith(['VIEWER'], [
  'departments.view',
  'locations.view',
  'employees.view',
])

/** A hypothetical read-only user of the asset register: may view assets and nothing else. */
export const ASSET_VIEWER_SESSION = sessionWith(['VIEWER'], ['assets.view'])

/** A hypothetical user who may see assignments but not assign or return, nor open assets or employees. */
export const ASSIGNMENT_VIEWER_SESSION = sessionWith(['VIEWER'], ['assignments.view'])

/** A hypothetical user who may return assets (and see assignments) but not assign them. */
export const ASSIGNMENT_RETURNER_SESSION = sessionWith(['VIEWER'], ['assignments.view', 'assignments.return', 'assets.view'])

/** A hypothetical user who may view reports and nothing else. */
export const REPORTS_VIEWER_SESSION = sessionWith(['VIEWER'], ['reports.view'])

/** A hypothetical user who may view stock and nothing else (no movements, no item changes). */
export const STOCK_VIEWER_SESSION = sessionWith(['VIEWER'], ['stock.view'])

/** A hypothetical user who may view stock and issue it, but not adjust, dispose of or edit it. */
export const STOCK_ISSUER_SESSION = sessionWith(['VIEWER'], ['stock.view', 'stock.issue'])

/** A hypothetical user who may view purchases and nothing else. */
export const PURCHASE_VIEWER_SESSION = sessionWith(['VIEWER'], ['purchases.view'])

/** A hypothetical user who may view and receive purchases, but not create, edit, confirm or cancel them. */
export const PURCHASE_RECEIVER_SESSION = sessionWith(['VIEWER'], ['purchases.view', 'purchases.receive'])

/** A hypothetical user who may view maintenance records and nothing else. */
export const MAINTENANCE_VIEWER_SESSION = sessionWith(['VIEWER'], ['maintenance.view'])

/** A hypothetical user who may view and resolve or cancel maintenance, but not report, edit or start it. */
export const MAINTENANCE_CLOSER_SESSION = sessionWith(['VIEWER'], ['maintenance.view', 'maintenance.close', 'assets.view'])

/** A hypothetical user who may view import batches but not upload, validate or import. */
export const IMPORT_VIEWER_SESSION = sessionWith(['VIEWER'], ['imports.view'])

/** A hypothetical user who may view and export reports, and open no module. */
export const REPORTS_EXPORTER_SESSION = sessionWith(['VIEWER'], ['reports.view', 'reports.export'])

/** A hypothetical user who may view user accounts and nothing else (no create, reset or status changes). */
export const USER_ACCOUNT_VIEWER_SESSION = sessionWith(['VIEWER'], ['users.view'])

/** A hypothetical account manager who may view and create accounts (with employees.view) but not reset or change status. */
export const USER_ACCOUNT_CREATOR_SESSION = sessionWith(['VIEWER'], ['users.view', 'users.create', 'employees.view'])

/** A hypothetical user with users.create but without employees.view, so no employee can be chosen. */
export const USER_CREATOR_WITHOUT_EMPLOYEES_SESSION = sessionWith(['VIEWER'], ['users.view', 'users.create'])
