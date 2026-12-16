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
} as const

/** A list path with filters in its query string, e.g. /employees?departmentId=<id>. Empty values are left out. */
export function buildFilteredListPath(path: string, filters: Record<string, string>): string {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '')).toString()
  return query ? `${path}?${query}` : path
}
