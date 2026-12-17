import { apiClient, type DownloadedFile } from '@/lib/api/apiClient'
import type { ApiSuccessResponse } from '@/lib/api/apiResponse.types'
import type { ExportFormat, ExportReportType, ReportQuery } from '../types/report.types'

/** Drops empty filter values so the backend sees only the filters in use. */
export function compactQuery(query: ReportQuery): ReportQuery {
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''))
}

/**
 * GET /api/reports/<endpoint> — requires reports.view. Returns the response's
 * `data`; each report page reads its own shape (see report.types.ts).
 */
export async function fetchReport<TData>(endpoint: string, query: ReportQuery, signal?: AbortSignal): Promise<TData> {
  const response = await apiClient.get<ApiSuccessResponse<TData>>(`/reports/${endpoint}`, { query: compactQuery(query), signal })
  return response.data
}

/**
 * GET /api/reports/exports/:reportType?format=… — requires reports.export.
 * CSV is streamed (at most 50,000 rows), XLSX is built in one piece (at most
 * 20,000 rows, three at a time server-wide). Over-limit exports are refused
 * with 400 EXPORT_LIMIT_EXCEEDED, never truncated; a busy server answers 503
 * EXPORT_CONCURRENCY_LIMIT with Retry-After.
 */
export async function downloadReportExport(
  reportType: ExportReportType,
  format: ExportFormat,
  filters: ReportQuery,
): Promise<DownloadedFile | null> {
  return apiClient.download(`/reports/exports/${encodeURIComponent(reportType)}`, {
    query: { format, ...compactQuery(filters) },
  })
}
