/**
 * Every URL path of the application, in one place. Use these constants for
 * links and redirects instead of string literals.
 */
export const ROUTE_PATHS = {
  login: '/login',
  changePassword: '/change-password',

  dashboard: '/',
  assets: '/assets',
  assignments: '/assignments',
  stock: '/stock',
  maintenance: '/maintenance',
  employees: '/employees',
  departments: '/departments',
  locations: '/locations',
  purchasing: '/purchasing',
  imports: '/imports',
  reports: '/reports',
  userAccounts: '/administration/users',
} as const

export type RoutePath = (typeof ROUTE_PATHS)[keyof typeof ROUTE_PATHS]

/** Path of one record's page, e.g. /departments/<id>. Ids are the backend's internal ids. */
export const RECORD_PATHS = {
  asset: (assetId: string) => `${ROUTE_PATHS.assets}/${encodeURIComponent(assetId)}`,
  department: (departmentId: string) => `${ROUTE_PATHS.departments}/${encodeURIComponent(departmentId)}`,
  location: (locationId: string) => `${ROUTE_PATHS.locations}/${encodeURIComponent(locationId)}`,
  employee: (employeeId: string) => `${ROUTE_PATHS.employees}/${encodeURIComponent(employeeId)}`,
  assignment: (assignmentId: string) => `${ROUTE_PATHS.assignments}/${encodeURIComponent(assignmentId)}`,
  maintenance: (maintenanceId: string) => `${ROUTE_PATHS.maintenance}/${encodeURIComponent(maintenanceId)}`,
  stockItem: (stockItemId: string) => `${ROUTE_PATHS.stock}/${encodeURIComponent(stockItemId)}`,
  purchase: (purchaseId: string) => `${ROUTE_PATHS.purchasing}/${encodeURIComponent(purchaseId)}`,
  purchaseEdit: (purchaseId: string) => `${ROUTE_PATHS.purchasing}/${encodeURIComponent(purchaseId)}/edit`,
  purchaseReceive: (purchaseId: string) => `${ROUTE_PATHS.purchasing}/${encodeURIComponent(purchaseId)}/receive`,
  importBatch: (batchId: string) => `${ROUTE_PATHS.imports}/${encodeURIComponent(batchId)}`,
  userAccount: (userId: string) => `${ROUTE_PATHS.userAccounts}/${encodeURIComponent(userId)}`,
} as const

/** Pages inside a module that are not a single record's page. */
export const MODULE_PAGE_PATHS = {
  stockMovements: `${ROUTE_PATHS.stock}/movements`,
  newPurchase: `${ROUTE_PATHS.purchasing}/new`,
  newImport: `${ROUTE_PATHS.imports}/new`,
  /** One report of the catalogue, by its id (see features/reports reportCatalogue). */
  report: (reportId: string) => `${ROUTE_PATHS.reports}/${encodeURIComponent(reportId)}`,
  /** Create an account; `?employeeId=<id>` preselects the employee. */
  newUserAccount: `${ROUTE_PATHS.userAccounts}/new`,
} as const

/** A list path with filters in its query string, e.g. /employees?departmentId=<id>. Empty values are left out. */
export function buildFilteredListPath(path: string, filters: Record<string, string>): string {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '')).toString()
  return query ? `${path}?${query}` : path
}
