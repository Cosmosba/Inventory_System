import type { QueryClient } from '@tanstack/react-query'

/**
 * Root query keys of the organisation data (departments, locations,
 * employees) and of the lookups used to pick them. Each feature builds its
 * own keys under its root.
 *
 * The three record types show each other's data: an employee shows its
 * department and location names, a department its manager and counts, a
 * location its department. A change to any of them can therefore make the
 * others' cached data stale, so every organisation mutation invalidates all
 * four roots. Only queries on screen are refetched; the rest are refetched
 * when next used.
 */
export const ORGANISATION_QUERY_ROOTS = {
  departments: ['departments'],
  locations: ['locations'],
  employees: ['employees'],
  lookups: ['organisation-lookups'],
} as const

/**
 * Root keys of other records that display organisation data (an asset or an
 * assignment shows its department, location and employee; the dashboard's
 * reports group assets by department). They are refreshed with the
 * organisation data so a renamed department, for example, is not shown under
 * its old name.
 *
 * `stock` holds stock items and their movement ledger (a movement shows the
 * employee or department stock was issued to).
 *
 * `reports` holds the dashboard's report data. Asset, assignment, stock and
 * purchase changes invalidate it too, so the dashboard is current when the
 * user returns to it.
 *
 * `userAccounts` holds the user account register and details, which show the
 * employee's name, email and job title.
 */
export const ORGANISATION_DEPENDENT_QUERY_ROOTS = {
  assets: ['assets'],
  assignments: ['assignments'],
  stock: ['stock'],
  reports: ['reports'],
  userAccounts: ['users'],
} as const

/**
 * Root keys of the procurement data. They live here, beside the other roots,
 * because the stock and purchasing features refresh each other's data: a
 * purchase line shows its stock item, and receiving a purchase changes stock
 * quantities. `vendors` holds the vendor pickers' options.
 */
export const PROCUREMENT_QUERY_ROOTS = {
  purchases: ['purchases'],
  vendors: ['vendors'],
} as const

/**
 * Root key of the maintenance records. A record shows its asset's tag, name,
 * status and condition, so asset changes refresh it; opening, resolving and
 * cancelling maintenance change the asset, so they refresh the assets root.
 */
export const MAINTENANCE_QUERY_ROOT = ['maintenance'] as const

export function invalidateOrganisationData(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [...Object.values(ORGANISATION_QUERY_ROOTS), ...Object.values(ORGANISATION_DEPENDENT_QUERY_ROOTS)].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  ).then(() => undefined)
}
