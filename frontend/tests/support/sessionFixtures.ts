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
