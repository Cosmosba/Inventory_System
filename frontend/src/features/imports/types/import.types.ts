/**
 * Import batches and rows as returned by /api/imports
 * (server/src/controllers/importController.ts, services/importBatchService.ts,
 * services/importValidationService.ts).
 */

/** The `category` values the backend accepts (importTemplateService IMPORT_CATEGORIES). */
export const IMPORT_CATEGORIES = [
  'serialized_assets',
  'stock_items',
  'employees',
  'departments',
  'locations',
  'asset_categories',
  'vendors',
] as const
export type ImportCategory = (typeof IMPORT_CATEGORIES)[number]

export const IMPORT_BATCH_STATUSES = [
  'PENDING',
  'PENDING_RETRY',
  'IN_PROGRESS',
  'COMPLETED',
  'COMPLETED_WITH_ERRORS',
  'FAILED',
] as const
export type ImportBatchStatus = (typeof IMPORT_BATCH_STATUSES)[number]

export const IMPORT_ROW_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'SKIPPED'] as const
export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number]

export interface ImportBatchUser {
  id: string
  username: string
  email: string
}

/**
 * A batch (BATCH_SELECT). `entityType` is a string: batches created before
 * the current categories existed may carry other values, which are shown as
 * sent. The lease token the backend also returns is not used by the frontend.
 */
export interface ImportBatch {
  id: string
  fileName: string
  entityType: string
  totalRows: number
  successfulRows: number
  failedRows: number
  status: ImportBatchStatus
  importedByUserId: string | null
  importedBy: ImportBatchUser | null
  createdAt: string
  completedAt: string | null
  leaseExpiresAt: string | null
  executionAttempts: number
  executionError: string | null
}

/** GET /batches/:id/summary: the batch with live row counts. progressPercent is null before execution starts. */
export interface ImportBatchSummary extends ImportBatch {
  pendingRows: number
  skippedRows: number
  progressPercent: number | null
}

/** What execution recorded about a supplied Asset Tag (serialized asset imports). */
export interface AssetTagExecutionNote {
  /** The value as uploaded (trimmed). */
  supplied: string
  /** The tag the created asset received. */
  assigned: string
  normalised: string | null
  outcome: 'PRESERVED' | 'REPLACED'
  reason: string | null
  message: string
}

/**
 * One uploaded row (GET /batches/:id/rows and /rows/:rowId). `rawData` holds
 * the original cell values keyed by the uploaded column headers. The
 * resolved references (resolvedData) are never sent by these endpoints.
 */
export interface ImportRow {
  id: string
  batchId: string
  rowNumber: number
  rawData: Record<string, unknown>
  status: ImportRowStatus
  errorMessage: string | null
  executionNotes: { assetTag?: AssetTagExecutionNote } | null
  createdEntityId: string | null
  createdAt: string
}

export interface ImportValidationIssue {
  severity: 'ERROR' | 'WARNING'
  code: string
  column: string | null
  message: string
  value?: string
}

export interface ImportRowValidation {
  rowId: string
  rowNumber: number
  status: 'VALID' | 'INVALID'
  issues: ImportValidationIssue[]
}

export interface ImportHeaderIssue {
  severity: 'ERROR' | 'WARNING'
  code: string
  column: string
  message: string
}

/**
 * POST /batches/:id/validate (200, or 422 HEADER_ERROR with this body as
 * `data`). Authoritative: `canProceed` is false when any row has an error.
 */
export interface ImportValidationPreview {
  batchId: string
  entityType: string
  fileName: string
  headerIssues: ImportHeaderIssue[]
  status: 'HEADER_ERROR' | 'OK'
  totalRows: number
  validRows: number
  invalidRows: number
  warningRows: number
  canProceed: boolean
  blockedReason: string | null
  rows: ImportRowValidation[]
}

/** A validation result kept for the batch page, with the time it was produced. */
export interface ImportValidationResult {
  preview: ImportValidationPreview
  validatedAt: string
}

export interface ImportBatchListParams {
  entityType: string
  status: ImportBatchStatus | ''
  /** Inclusive local calendar dates (YYYY-MM-DD) of the upload. */
  createdFrom: string
  createdTo: string
  page: number
  pageSize: number
}

export interface ImportRowListParams {
  status: ImportRowStatus | ''
  page: number
  pageSize: number
}

/**
 * What an execute request ended with.
 *
 * - completed: 200 COMPLETED or 207 COMPLETED_WITH_ERRORS.
 * - failed: 500 EXECUTION_ABORTED_CONFIRMED (the batch is FAILED).
 * - uncertain: 500 EXECUTION_ABORTED_UNCERTAIN, or no usable answer (network
 *   failure, server error): whether rows were imported is not known until the
 *   batch is read again.
 * - rejected: 409, the batch could not be executed in its current state.
 */
export type ImportExecutionOutcome =
  | { kind: 'completed'; status: 'COMPLETED' | 'COMPLETED_WITH_ERRORS'; message: string }
  | { kind: 'failed'; message: string }
  | { kind: 'uncertain'; message: string }
  | { kind: 'rejected'; code: string | undefined; message: string }

export interface ImportRetryResult {
  batch: ImportBatch
  rowsReset: number
}
