import type {
  ImportBatchSummary,
  ImportRow,
  ImportValidationPreview,
} from '@/features/imports/types/import.types'

/**
 * Import batches, rows and validation results shaped like the backend's
 * responses (importBatchService BATCH_SELECT, importValidationService).
 * Fixture data only: no real batches.
 */

export const BATCH_ID = '6a1f9a52-1111-4c2b-9a7e-000000000001'

export function batchSummary(overrides: Partial<ImportBatchSummary> = {}): ImportBatchSummary {
  return {
    id: BATCH_ID,
    fileName: 'laptops-december.xlsx',
    entityType: 'serialized_assets',
    totalRows: 3,
    successfulRows: 0,
    failedRows: 0,
    status: 'PENDING',
    importedByUserId: 'user-fixture',
    importedBy: { id: 'user-fixture', username: 'fixture.user', email: 'fixture.user@example.org' },
    createdAt: '2026-12-10T09:00:00.000Z',
    completedAt: null,
    leaseExpiresAt: null,
    executionAttempts: 0,
    executionError: null,
    pendingRows: 3,
    skippedRows: 0,
    progressPercent: null,
    ...overrides,
  }
}

export function importRow(rowNumber: number, overrides: Partial<ImportRow> = {}): ImportRow {
  return {
    id: `row-${rowNumber}`,
    batchId: BATCH_ID,
    rowNumber,
    rawData: { Name: `Laptop ${rowNumber}`, 'Serial Number': `SN-${rowNumber}`, Category: 'Laptops' },
    status: 'PENDING',
    errorMessage: null,
    executionNotes: null,
    createdEntityId: null,
    createdAt: '2026-12-10T09:00:00.000Z',
    ...overrides,
  }
}

export function validationPreview(overrides: Partial<ImportValidationPreview> = {}): ImportValidationPreview {
  return {
    batchId: BATCH_ID,
    entityType: 'serialized_assets',
    fileName: 'laptops-december.xlsx',
    headerIssues: [],
    status: 'OK',
    totalRows: 3,
    validRows: 3,
    invalidRows: 0,
    warningRows: 0,
    canProceed: true,
    blockedReason: null,
    rows: [1, 2, 3].map((rowNumber) => ({ rowId: `row-${rowNumber + 1}`, rowNumber: rowNumber + 1, status: 'VALID' as const, issues: [] })),
    ...overrides,
  }
}

/** A validation with one duplicate serial number (error) and one unknown location (warning). */
export const FAILED_VALIDATION = validationPreview({
  validRows: 2,
  invalidRows: 1,
  warningRows: 1,
  canProceed: false,
  blockedReason: '1 row has errors.',
  rows: [
    { rowId: 'row-2', rowNumber: 2, status: 'VALID', issues: [] },
    {
      rowId: 'row-3',
      rowNumber: 3,
      status: 'INVALID',
      issues: [{ severity: 'ERROR', code: 'DUPLICATE_IN_DB', column: 'Serial Number', message: 'Serial number already exists.', value: 'SN-3' }],
    },
    {
      rowId: 'row-4',
      rowNumber: 4,
      status: 'VALID',
      issues: [{ severity: 'WARNING', code: 'FK_NOT_FOUND', column: 'Location', message: 'Location not found; left empty.', value: 'Annex' }],
    },
  ],
})

/** A small .xlsx-named file above the backend's 100-byte minimum (its content is not a real workbook). */
export function workbookFile(name = 'laptops-december.xlsx', size = 2048): File {
  return new File(['x'.repeat(size)], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}
