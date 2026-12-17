import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeftRight,
  Boxes,
  Building2,
  ChartColumn,
  FileSpreadsheet,
  LayoutDashboard,
  MapPin,
  Monitor,
  ShoppingCart,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react'
import {
  NO_PERMISSION_REQUIRED,
  requiresPermission,
  satisfiesRequirement,
  type PermissionRequirement,
} from '@/lib/permissions/permissionChecks'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { ROUTE_PATHS } from './routePaths'

/**
 * The application's modules: the single source for the sidebar, the
 * permission each module's route requires, and whether the module is built
 * yet.
 *
 * - `status: 'available'`: the module has a real page.
 * - `status: 'planned'`: the navigation entry exists, but the route shows a
 *   "not yet available" notice instead of a page. No placeholder data is shown.
 *
 * `requirement` mirrors the backend permission that guards the module's list
 * endpoint, so an entry is shown only to users who could actually use it.
 * When a module is implemented, change its status and register its page in
 * src/app/router/appRouter.tsx.
 */

export type ModuleStatus = 'available' | 'planned'

export type ModuleId =
  | 'dashboard'
  | 'assets'
  | 'assignments'
  | 'stock'
  | 'maintenance'
  | 'employees'
  | 'departments'
  | 'locations'
  | 'purchasing'
  | 'imports'
  | 'reports'
  | 'userAccounts'

export interface AppModule {
  id: ModuleId
  label: string
  /** One line describing what the module is for; shown on the dashboard and placeholder notice. */
  description: string
  path: string
  icon: LucideIcon
  requirement: PermissionRequirement
  status: ModuleStatus
}

export interface ModuleSection {
  id: string
  label: string
  modules: readonly AppModule[]
}

export const MODULE_SECTIONS: readonly ModuleSection[] = [
  {
    id: 'overview',
    label: 'Overview',
    modules: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        description: 'Your starting point and an overview of the modules you can use.',
        path: ROUTE_PATHS.dashboard,
        icon: LayoutDashboard,
        requirement: NO_PERMISSION_REQUIRED,
        status: 'available',
      },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    modules: [
      {
        id: 'assets',
        label: 'Assets',
        description: 'Register serialized IT assets and manage their lifecycle.',
        path: ROUTE_PATHS.assets,
        icon: Monitor,
        requirement: requiresPermission(PERMISSIONS.assetsView),
        status: 'available',
      },
      {
        id: 'assignments',
        label: 'Assignments',
        description: 'Assign assets to employees and record their return.',
        path: ROUTE_PATHS.assignments,
        icon: ArrowLeftRight,
        requirement: requiresPermission(PERMISSIONS.assignmentsView),
        status: 'available',
      },
      {
        id: 'stock',
        label: 'Stock',
        description: 'Consumable stock items, their balances and the movement ledger.',
        path: ROUTE_PATHS.stock,
        icon: Boxes,
        requirement: requiresPermission(PERMISSIONS.stockView),
        status: 'available',
      },
      {
        id: 'maintenance',
        label: 'Maintenance',
        description: 'Asset problems reported, the work in progress and its resolution.',
        path: ROUTE_PATHS.maintenance,
        icon: Wrench,
        requirement: requiresPermission(PERMISSIONS.maintenanceView),
        status: 'available',
      },
    ],
  },
  {
    id: 'organisation',
    label: 'Organisation',
    modules: [
      {
        id: 'employees',
        label: 'Employees',
        description: 'Employee records, status and department transfers.',
        path: ROUTE_PATHS.employees,
        icon: Users,
        requirement: requiresPermission(PERMISSIONS.employeesView),
        status: 'available',
      },
      {
        id: 'departments',
        label: 'Departments',
        description: 'Departments and their managers.',
        path: ROUTE_PATHS.departments,
        icon: Building2,
        requirement: requiresPermission(PERMISSIONS.departmentsView),
        status: 'available',
      },
      {
        id: 'locations',
        label: 'Locations',
        description: 'Physical places where employees work and assets are kept.',
        path: ROUTE_PATHS.locations,
        icon: MapPin,
        requirement: requiresPermission(PERMISSIONS.locationsView),
        status: 'available',
      },
    ],
  },
  {
    id: 'procurement',
    label: 'Procurement',
    modules: [
      {
        id: 'purchasing',
        label: 'Purchasing',
        description: 'Purchase orders, confirmation and receiving into assets and stock.',
        path: ROUTE_PATHS.purchasing,
        icon: ShoppingCart,
        requirement: requiresPermission(PERMISSIONS.purchasesView),
        status: 'available',
      },
    ],
  },
  {
    id: 'data',
    label: 'Data',
    modules: [
      {
        id: 'imports',
        label: 'Imports',
        description: 'Import records from Excel workbooks and review the results.',
        path: ROUTE_PATHS.imports,
        icon: FileSpreadsheet,
        requirement: requiresPermission(PERMISSIONS.importsView),
        status: 'available',
      },
      {
        id: 'reports',
        label: 'Reports',
        description: 'Inventory, stock, purchasing and maintenance reports and exports.',
        path: ROUTE_PATHS.reports,
        icon: ChartColumn,
        requirement: requiresPermission(PERMISSIONS.reportsView),
        status: 'available',
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    modules: [
      {
        id: 'userAccounts',
        label: 'User accounts',
        description: 'Create user accounts, reset passwords and manage access.',
        path: ROUTE_PATHS.userAccounts,
        icon: UserCog,
        requirement: requiresPermission(PERMISSIONS.usersView),
        status: 'available',
      },
    ],
  },
]

export const ALL_MODULES: readonly AppModule[] = MODULE_SECTIONS.flatMap((section) => section.modules)

export function getModule(id: ModuleId): AppModule {
  const appModule = ALL_MODULES.find((entry) => entry.id === id)
  if (!appModule) throw new Error(`Unknown module: ${id}`)
  return appModule
}

/**
 * The sections and modules a user with these permissions may open. Sections
 * left without modules are dropped. Used by the sidebar and the dashboard.
 */
export function getAccessibleModuleSections(permissions: readonly string[]): ModuleSection[] {
  return MODULE_SECTIONS.map((section) => ({
    ...section,
    modules: section.modules.filter((entry) => satisfiesRequirement(permissions, entry.requirement)),
  })).filter((section) => section.modules.length > 0)
}
