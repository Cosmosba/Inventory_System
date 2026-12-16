import { useCallback, useMemo } from 'react'
import {
  hasPermission,
  satisfiesRequirement,
  type PermissionRequirement,
} from '@/lib/permissions/permissionChecks'
import type { PermissionName } from '@/lib/permissions/permissionNames'
import { useCurrentUserSession } from './useCurrentUserSession'

const NO_ENTRIES: readonly string[] = []

/**
 * Permission checks for the signed-in user, for showing or hiding navigation
 * and actions. Signed-out users have no permissions. The backend enforces
 * every permission regardless of what the UI shows.
 */
export function usePermissions() {
  const { data: session } = useCurrentUserSession()
  const permissions = session?.permissions ?? NO_ENTRIES
  const roles = session?.roles ?? NO_ENTRIES

  const can = useCallback((permission: PermissionName) => hasPermission(permissions, permission), [permissions])
  const meets = useCallback(
    (requirement: PermissionRequirement) => satisfiesRequirement(permissions, requirement),
    [permissions],
  )

  return useMemo(() => ({ roles, permissions, can, meets }), [roles, permissions, can, meets])
}
