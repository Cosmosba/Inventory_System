/**
 * Permission names defined by the backend (server/src/config/rbacDefinitions.ts).
 *
 * The backend is the source of truth: it enforces every permission on every
 * request, and GET /api/auth/me returns the signed-in user's effective
 * permissions. This list exists so frontend code refers to permissions by a
 * typed constant instead of a free-form string. Keep it in sync when the
 * backend adds permissions.
 */
export const PERMISSIONS = {
  usersCreate: 'users.create',
  usersResetPassword: 'users.reset_password',
  usersView: 'users.view',
  usersActivate: 'users.activate',
  usersDeactivate: 'users.deactivate',

  departmentsView: 'departments.view',
  departmentsCreate: 'departments.create',
  departmentsUpdate: 'departments.update',

  locationsView: 'locations.view',
  locationsCreate: 'locations.create',
  locationsUpdate: 'locations.update',

  assetCategoriesView: 'asset_categories.view',
  assetCategoriesCreate: 'asset_categories.create',
  assetCategoriesUpdate: 'asset_categories.update',

  vendorsView: 'vendors.view',
  vendorsCreate: 'vendors.create',
  vendorsUpdate: 'vendors.update',
  vendorsDeactivate: 'vendors.deactivate',

  employeesView: 'employees.view',
  employeesCreate: 'employees.create',
  employeesUpdate: 'employees.update',
  employeesChangeStatus: 'employees.change_status',
  employeesTransfer: 'employees.transfer',

  assetsView: 'assets.view',
  assetsRegister: 'assets.register',
  assetsUpdate: 'assets.update',
  assetsRetire: 'assets.retire',
  assetsDispose: 'assets.dispose',

  assignmentsView: 'assignments.view',
  assignmentsAssign: 'assignments.assign',
  assignmentsReturn: 'assignments.return',

  purchasesView: 'purchases.view',
  purchasesCreate: 'purchases.create',
  purchasesUpdate: 'purchases.update',
  purchasesConfirm: 'purchases.confirm',
  purchasesReceive: 'purchases.receive',
  purchasesCancel: 'purchases.cancel',

  stockView: 'stock.view',
  stockCreateItem: 'stock.create_item',
  stockUpdateItem: 'stock.update_item',
  stockIssue: 'stock.issue',
  stockReturn: 'stock.return',
  stockAdjust: 'stock.adjust',

  maintenanceView: 'maintenance.view',
  maintenanceCreate: 'maintenance.create',
  maintenanceUpdate: 'maintenance.update',
  maintenanceClose: 'maintenance.close',

  importsView: 'imports.view',
  importsExecute: 'imports.execute',

  reportsView: 'reports.view',
  reportsExport: 'reports.export',
} as const

export type PermissionName = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]

export const ALL_PERMISSION_NAMES: readonly PermissionName[] = Object.values(PERMISSIONS)
