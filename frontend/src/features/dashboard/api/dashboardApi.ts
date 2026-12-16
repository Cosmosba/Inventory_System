import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse } from '@/lib/api/apiResponse.types'
import type { DashboardMetrics, DashboardPeriodRange } from '../types/dashboard.types'

/**
 * GET /api/reports/dashboard — requires reports.view. One consolidated
 * response: the dashboard makes no other report requests.
 */
export async function fetchDashboardMetrics(range: DashboardPeriodRange, signal?: AbortSignal): Promise<DashboardMetrics> {
  const response = await apiClient.get<ApiSuccessResponse<DashboardMetrics>>('/reports/dashboard', {
    query: { dateFrom: range.dateFrom, dateTo: range.dateTo },
    signal,
  })
  return response.data
}
