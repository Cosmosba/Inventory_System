import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchDashboardMetrics } from '../api/dashboardApi'
import { dashboardQueryKeys } from '../api/dashboardQueryKeys'
import type { DashboardPeriodRange } from '../types/dashboard.types'

/** Report figures change with every asset, assignment and order; a minute is fresh enough. */
const DASHBOARD_STALE_TIME = 60_000

/**
 * The dashboard snapshot. Requested only when the user may view reports
 * (`enabled`), so users without reports.view make no request. No polling:
 * it is refetched when stale on return, on invalidation by a change made in
 * the app, or on request (Refresh).
 */
export function useDashboardMetrics(range: DashboardPeriodRange, enabled: boolean) {
  return useQuery({
    queryKey: dashboardQueryKeys.metrics(range),
    queryFn: ({ signal }) => fetchDashboardMetrics(range, signal),
    enabled,
    staleTime: DASHBOARD_STALE_TIME,
    placeholderData: keepPreviousData,
  })
}
