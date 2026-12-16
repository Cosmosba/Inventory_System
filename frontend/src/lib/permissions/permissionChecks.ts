import type { PermissionName } from './permissionNames'

/**
 * Pure permission checks over the permission list returned by
 * GET /api/auth/me. They decide what the UI shows; the backend still
 * enforces every permission on every request.
 */

export type PermissionRequirement =
  | { kind: 'none' }
  | { kind: 'all'; permissions: readonly PermissionName[] }
  | { kind: 'any'; permissions: readonly PermissionName[] }

export const NO_PERMISSION_REQUIRED: PermissionRequirement = { kind: 'none' }

export function requiresPermission(permission: PermissionName): PermissionRequirement {
  return { kind: 'all', permissions: [permission] }
}

export function requiresAnyPermission(...permissions: PermissionName[]): PermissionRequirement {
  return { kind: 'any', permissions }
}

export function hasPermission(granted: readonly string[], permission: PermissionName): boolean {
  return granted.includes(permission)
}

export function hasAllPermissions(granted: readonly string[], permissions: readonly PermissionName[]): boolean {
  return permissions.every((permission) => granted.includes(permission))
}

export function hasAnyPermission(granted: readonly string[], permissions: readonly PermissionName[]): boolean {
  return permissions.some((permission) => granted.includes(permission))
}

export function satisfiesRequirement(granted: readonly string[], requirement: PermissionRequirement): boolean {
  switch (requirement.kind) {
    case 'none':
      return true
    case 'all':
      return hasAllPermissions(granted, requirement.permissions)
    case 'any':
      // An empty "any" list grants nothing: a misconfigured entry fails closed.
      return requirement.permissions.length > 0 && hasAnyPermission(granted, requirement.permissions)
  }
}
