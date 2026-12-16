import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { DashboardPeriodRange } from '../types/dashboard.types'

/**
 * Under the reports root, which organisation, asset and assignment changes
 * invalidate, so the dashboard is refetched when the user returns to it.
 */
export const dashboardQueryKeys = {
  all: [...ORGANISATION_DEPENDENT_QUERY_ROOTS.reports, 'dashboard'] as const,
  metrics: (range: DashboardPeriodRange) => [...ORGANISATION_DEPENDENT_QUERY_ROOTS.reports, 'dashboard', range] as const,
}
