import { describe, expect, it } from 'vitest'
import {
  NO_PERMISSION_REQUIRED,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  requiresAnyPermission,
  requiresPermission,
  satisfiesRequirement,
} from '@/lib/permissions/permissionChecks'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { describeRoles, getRoleLabel } from '@/lib/permissions/roleLabels'

const granted = [PERMISSIONS.assetsView, PERMISSIONS.stockView]

describe('permission checks', () => {
  it('hasPermission / hasAll / hasAny', () => {
    expect(hasPermission(granted, PERMISSIONS.assetsView)).toBe(true)
    expect(hasPermission(granted, PERMISSIONS.usersView)).toBe(false)
    expect(hasAllPermissions(granted, [PERMISSIONS.assetsView, PERMISSIONS.stockView])).toBe(true)
    expect(hasAllPermissions(granted, [PERMISSIONS.assetsView, PERMISSIONS.usersView])).toBe(false)
    expect(hasAnyPermission(granted, [PERMISSIONS.usersView, PERMISSIONS.stockView])).toBe(true)
  })

  it('satisfiesRequirement', () => {
    expect(satisfiesRequirement([], NO_PERMISSION_REQUIRED)).toBe(true)
    expect(satisfiesRequirement(granted, requiresPermission(PERMISSIONS.assetsView))).toBe(true)
    expect(satisfiesRequirement(granted, requiresPermission(PERMISSIONS.usersCreate))).toBe(false)
    expect(satisfiesRequirement(granted, requiresAnyPermission(PERMISSIONS.usersView, PERMISSIONS.stockView))).toBe(true)
  })

  it('an empty "any" requirement fails closed', () => {
    expect(satisfiesRequirement(granted, requiresAnyPermission())).toBe(false)
  })

  it('matching is exact (no prefix or case-insensitive matches)', () => {
    expect(hasPermission(['assets.view.extra', 'ASSETS.VIEW'], PERMISSIONS.assetsView)).toBe(false)
  })
})

describe('role labels', () => {
  it('labels known roles and passes unknown ones through', () => {
    expect(getRoleLabel('ADMIN')).toBe('Administrator')
    expect(getRoleLabel('IT_STAFF')).toBe('IT Staff')
    expect(getRoleLabel('AUDITOR')).toBe('AUDITOR')
    expect(describeRoles([])).toBe('No role assigned')
  })
})
