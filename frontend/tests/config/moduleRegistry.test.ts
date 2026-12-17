import { describe, expect, it } from 'vitest'
import { ALL_MODULES, MODULE_SECTIONS, getAccessibleModuleSections } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'
import { ALL_PERMISSION_NAMES, PERMISSIONS } from '@/lib/permissions/permissionNames'

/** Permissions of the backend's roles (server/src/config/rbacDefinitions.ts). */
const ADMIN_ONLY = [
  PERMISSIONS.usersCreate,
  PERMISSIONS.usersResetPassword,
  PERMISSIONS.usersView,
  PERMISSIONS.usersActivate,
  PERMISSIONS.usersDeactivate,
] as const
const ADMIN_PERMISSIONS = [...ALL_PERMISSION_NAMES]
const IT_STAFF_PERMISSIONS = ALL_PERMISSION_NAMES.filter((name) => !(ADMIN_ONLY as readonly string[]).includes(name))

const visibleIds = (permissions: readonly string[]) =>
  getAccessibleModuleSections(permissions).flatMap((section) => section.modules.map((entry) => entry.id))

describe('module registry', () => {
  it('has unique ids and paths, all taken from ROUTE_PATHS', () => {
    const ids = ALL_MODULES.map((entry) => entry.id)
    const paths = ALL_MODULES.map((entry) => entry.path)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(paths).size).toBe(paths.length)
    const knownPaths: string[] = Object.values(ROUTE_PATHS)
    for (const path of paths) expect(knownPaths).toContain(path)
  })

  it('only references permissions the backend defines', () => {
    for (const entry of ALL_MODULES) {
      if (entry.requirement.kind === 'none') continue
      for (const permission of entry.requirement.permissions) expect(ALL_PERMISSION_NAMES).toContain(permission)
    }
  })

  it('only the dashboard is open to every signed-in user', () => {
    const open = ALL_MODULES.filter((entry) => entry.requirement.kind === 'none').map((entry) => entry.id)
    expect(open).toEqual(['dashboard'])
  })

  it('every module is available in this release', () => {
    expect(ALL_MODULES.filter((entry) => entry.status === 'available').map((entry) => entry.id)).toEqual([
      'dashboard',
      'assets',
      'assignments',
      'stock',
      'maintenance',
      'employees',
      'departments',
      'locations',
      'purchasing',
      'imports',
      'reports',
      'userAccounts',
    ])
    expect(ALL_MODULES.filter((entry) => entry.status === 'planned')).toEqual([])
  })

  it('guards the available modules with their backend view permissions', () => {
    const requirementOf = (id: string) => ALL_MODULES.find((entry) => entry.id === id)?.requirement
    expect(requirementOf('assets')).toEqual({ kind: 'all', permissions: ['assets.view'] })
    expect(requirementOf('assignments')).toEqual({ kind: 'all', permissions: ['assignments.view'] })
    expect(requirementOf('stock')).toEqual({ kind: 'all', permissions: ['stock.view'] })
    expect(requirementOf('purchasing')).toEqual({ kind: 'all', permissions: ['purchases.view'] })
    expect(requirementOf('maintenance')).toEqual({ kind: 'all', permissions: ['maintenance.view'] })
    expect(requirementOf('departments')).toEqual({ kind: 'all', permissions: ['departments.view'] })
    expect(requirementOf('locations')).toEqual({ kind: 'all', permissions: ['locations.view'] })
    expect(requirementOf('employees')).toEqual({ kind: 'all', permissions: ['employees.view'] })
    expect(requirementOf('userAccounts')).toEqual({ kind: 'all', permissions: ['users.view'] })
  })

  it('has the expected sidebar sections', () => {
    expect(MODULE_SECTIONS.map((section) => section.label)).toEqual([
      'Overview',
      'Inventory',
      'Organisation',
      'Procurement',
      'Data',
      'Administration',
    ])
  })
})

describe('getAccessibleModuleSections', () => {
  it('ADMIN sees every module, including administration', () => {
    expect(visibleIds(ADMIN_PERMISSIONS)).toEqual(ALL_MODULES.map((entry) => entry.id))
  })

  it('IT_STAFF sees operational modules but not user administration', () => {
    const ids = visibleIds(IT_STAFF_PERMISSIONS)
    expect(ids).not.toContain('userAccounts')
    expect(ids).toEqual(ALL_MODULES.map((entry) => entry.id).filter((id) => id !== 'userAccounts'))
    expect(getAccessibleModuleSections(IT_STAFF_PERMISSIONS).map((section) => section.label)).not.toContain(
      'Administration',
    )
  })

  it('a user with no permissions sees only the dashboard', () => {
    expect(visibleIds([])).toEqual(['dashboard'])
  })

  it('each module appears only with its own permission', () => {
    expect(visibleIds([PERMISSIONS.stockView])).toEqual(['dashboard', 'stock'])
  })
})
