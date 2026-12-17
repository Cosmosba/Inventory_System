import { apiClient, type DownloadedFile } from '@/lib/api/apiClient'
import { isApiError } from '@/lib/api/apiError'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  ImportBatch,
  ImportBatchListParams,
  ImportBatchSummary,
  ImportCategory,
  ImportExecutionOutcome,
  ImportRetryResult,
  ImportRow,
  ImportRowListParams,
  ImportValidationPreview,
} from '../types/import.types'

/**
 * Calls to /api/imports. Viewing needs imports.view; uploading, validating,
 * executing and resetting a batch need imports.execute. Batches cannot be
 * edited or deleted, and their rows cannot be corrected: a corrected file is
 * uploaded as a new batch.
 */

function batchPath(batchId: string, suffix = ''): string {
  return `/imports/batches/${encodeURIComponent(batchId)}${suffix}`
}

/** Start of a local calendar day (or of the day after, for an inclusive end) as an ISO timestamp. */
function localDayBoundary(isoDate: string, endOfDay: boolean): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return undefined
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + (endOfDay ? 1 : 0))
  if (endOfDay) date.setMilliseconds(-1)
  return date.toISOString()
}

/**
 * GET /api/imports/batches — newest first. `createdAfter`/`createdBefore`
 * compare timestamps, so the chosen days are sent as the start of the first
 * day and the last moment of the last day in the user's time zone.
 */
export async function listImportBatches(
  params: ImportBatchListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<ImportBatch>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<ImportBatch>>>('/imports/batches', {
    query: {
      entityType: params.entityType || undefined,
      status: params.status || undefined,
      createdAfter: params.createdFrom ? localDayBoundary(params.createdFrom, false) : undefined,
      createdBefore: params.createdTo ? localDayBoundary(params.createdTo, true) : undefined,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/imports/batches/:id/summary — the batch and its live row counts, without rows. */
export async function getImportBatchSummary(batchId: string, signal?: AbortSignal): Promise<ImportBatchSummary> {
  const response = await apiClient.get<ApiSuccessResponse<{ batch: ImportBatchSummary }>>(batchPath(batchId, '/summary'), {
    signal,
  })
  return response.data.batch
}

/** GET /api/imports/batches/:id/rows — rows in row-number order, optionally of one status. */
export async function listImportBatchRows(
  batchId: string,
  params: ImportRowListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<ImportRow>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<ImportRow>>>(batchPath(batchId, '/rows'), {
    query: { status: params.status || undefined, page: params.page, pageSize: params.pageSize },
    signal,
  })
  return response.data
}

/** GET /api/imports/batches/:id/rows/:rowId — one row with its original values. */
export async function getImportBatchRow(batchId: string, rowId: string, signal?: AbortSignal): Promise<ImportRow> {
  const response = await apiClient.get<ApiSuccessResponse<{ row: ImportRow }>>(
    batchPath(batchId, `/rows/${encodeURIComponent(rowId)}`),
    { signal },
  )
  return response.data.row
}

/**
 * POST /api/imports/batches (multipart: `category` and `file`). Reads the
 * workbook and stores it as a PENDING batch; nothing is imported.
 */
export async function createImportBatch(category: ImportCategory, file: File): Promise<ImportBatch> {
  const formData = new FormData()
  // The category is sent before the file so it is read first.
  formData.append('category', category)
  formData.append('file', file, file.name)
  const response = await apiClient.postForm<ApiSuccessResponse<{ batch: ImportBatch }>>('/imports/batches', formData)
  return response.data.batch
}

function isValidationPreview(value: unknown): value is ImportValidationPreview {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { batchId?: unknown }).batchId === 'string' &&
    Array.isArray((value as { headerIssues?: unknown }).headerIssues)
  )
}

/**
 * POST /api/imports/batches/:id/validate — checks every row of a PENDING
 * batch and returns the result. It imports nothing; it does record the
 * references it resolved (categories, departments, locations, managers) on the
 * rows for the import to use. A workbook whose columns are wrong is answered
 * with 422 HEADER_ERROR and the same result shape, returned here as a result.
 */
export async function validateImportBatch(batchId: string): Promise<ImportValidationPreview> {
  try {
    const response = await apiClient.post<ApiSuccessResponse<ImportValidationPreview>>(batchPath(batchId, '/validate'))
    return response.data
  } catch (error) {
    if (isApiError(error) && error.status === 422 && error.code === 'HEADER_ERROR' && isValidationPreview(error.data)) {
      return error.data
    }
    throw error
  }
}

const EXECUTION_CONFLICT_STATUSES = new Set([409])

/**
 * POST /api/imports/batches/:id/execute — imports the batch's pending rows
 * and answers when it has finished (synchronous; at most 1,000 rows).
 *
 * Never retried: a lost answer is reported as `uncertain`, and the caller
 * reads the batch again to learn what happened. 401 and 403 are thrown so the
 * application's session handling applies.
 */
export async function executeImportBatch(batchId: string): Promise<ImportExecutionOutcome> {
  try {
    const response = await apiClient.post<ApiSuccessResponse<{ batchId: string; status: string }> & { code?: string }>(
      batchPath(batchId, '/execute'),
    )
    const status = response.code === 'COMPLETED_WITH_ERRORS' || response.data.status === 'COMPLETED_WITH_ERRORS'
      ? 'COMPLETED_WITH_ERRORS'
      : 'COMPLETED'
    return { kind: 'completed', status, message: response.message ?? '' }
  } catch (error) {
    if (!isApiError(error)) throw error
    if (error.status === 401 || error.status === 403 || error.status === 404 || error.status === 400) throw error
    if (EXECUTION_CONFLICT_STATUSES.has(error.status)) {
      return { kind: 'rejected', code: error.code, message: error.message }
    }
    if (error.status === 500 && error.code === 'EXECUTION_ABORTED_CONFIRMED') {
      return { kind: 'failed', message: error.message }
    }
    // EXECUTION_ABORTED_UNCERTAIN, any other server error, or no answer at all.
    return { kind: 'uncertain', message: error.code === 'EXECUTION_ABORTED_UNCERTAIN' ? error.message : '' }
  }
}

/** POST /api/imports/batches/:id/retry — resets a FAILED batch: its failed rows become pending again. */
export async function retryImportBatch(batchId: string): Promise<ImportRetryResult> {
  const response = await apiClient.post<ApiSuccessResponse<ImportRetryResult>>(batchPath(batchId, '/retry'))
  return response.data
}

/** GET /api/imports/template/:category — the backend's .xlsx template (imports.view). */
export async function downloadImportTemplate(category: ImportCategory): Promise<DownloadedFile | null> {
  return apiClient.download(`/imports/template/${encodeURIComponent(category)}`)
}

/** GET /api/imports/batches/:id/errors.csv — failed and skipped rows; null (204) when there are none. */
export async function downloadImportErrorReport(batchId: string): Promise<DownloadedFile | null> {
  return apiClient.download(batchPath(batchId, '/errors.csv'))
}
