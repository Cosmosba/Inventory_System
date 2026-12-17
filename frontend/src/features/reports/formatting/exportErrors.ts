import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { EXPORT_ROW_LIMITS } from './reportPresentation'

interface LimitData {
  rowCount?: unknown
  limit?: unknown
  format?: unknown
}

/** A message for a failed export, from the backend's codes (reportingExportController.ts). */
export function describeExportError(error: unknown): { title: string; message: string } {
  if (!isApiError(error)) return { title: 'The export failed', message: getErrorMessage(error) }
  if (error.code === 'EXPORT_LIMIT_EXCEEDED') {
    const data = (error.data ?? {}) as LimitData
    const rows = typeof data.rowCount === 'number' ? data.rowCount : undefined
    const limit = typeof data.limit === 'number' ? data.limit : undefined
    const isXlsx = data.format === 'xlsx'
    const csvFits = isXlsx && rows !== undefined && rows <= EXPORT_ROW_LIMITS.csv
    return {
      title: 'The export is too large',
      message: [
        rows !== undefined && limit !== undefined
          ? `It would contain ${rows > limit && isXlsx && rows === limit + 1 ? `more than ${formatCount(limit)}` : formatCount(rows)} rows; ${isXlsx ? 'Excel' : 'CSV'} exports are limited to ${formatCount(limit)}.`
          : error.message,
        csvFits ? 'Export as CSV instead, or narrow the filters.' : 'Narrow the filters and try again. Nothing was cut off: no file was created.',
      ].join(' '),
    }
  }
  if (error.code === 'EXPORT_CONCURRENCY_LIMIT' || error.status === 503) {
    const wait = error.retryAfterSeconds
    return {
      title: 'The server is busy with other Excel exports',
      message: `At most three Excel exports are prepared at a time. Try again${wait ? ` in about ${wait} seconds` : ' shortly'}, or export as CSV.`,
    }
  }
  if (error.isForbidden) {
    return { title: 'You cannot export reports', message: 'Your account does not have the export permission.' }
  }
  if (error.status === 400 && error.fieldErrors) {
    const details = Object.entries(error.fieldErrors)
      .map(([field, messages]) => `${field}: ${messages.join(', ')}`)
      .join('; ')
    return { title: 'The filters were not accepted', message: details || error.message }
  }
  if (error.status === 0) {
    return { title: 'The export did not finish', message: `${error.message} No file was saved. Try again.` }
  }
  return { title: 'The export failed', message: getErrorMessage(error) }
}
