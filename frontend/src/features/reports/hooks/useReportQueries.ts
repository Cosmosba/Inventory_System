import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { compactQuery, fetchReport } from '../api/reportApi'
import { reportQueryKeys } from '../api/reportQueryKeys'
import type { ReportQuery } from '../types/report.types'

/** A report read endpoint. The previous result stays visible while filters change. */
export function useReportData<TData>(endpoint: string, query: ReportQuery, enabled = true) {
  const compact = compactQuery(query)
  return useQuery({
    queryKey: reportQueryKeys.view(endpoint, compact),
    queryFn: ({ signal }) => fetchReport<TData>(endpoint, compact, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}
