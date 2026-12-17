import type { ImportBatchListParams, ImportRowListParams } from '../types/import.types'

export const IMPORTS_QUERY_ROOT = ['imports'] as const

export const importQueryKeys = {
  all: IMPORTS_QUERY_ROOT,
  list: (params: ImportBatchListParams) => [...IMPORTS_QUERY_ROOT, 'list', params] as const,
  batch: (batchId: string) => [...IMPORTS_QUERY_ROOT, 'batch', batchId] as const,
  summary: (batchId: string) => [...IMPORTS_QUERY_ROOT, 'batch', batchId, 'summary'] as const,
  rows: (batchId: string, params: ImportRowListParams) => [...IMPORTS_QUERY_ROOT, 'batch', batchId, 'rows', params] as const,
  row: (batchId: string, rowId: string) => [...IMPORTS_QUERY_ROOT, 'batch', batchId, 'row', rowId] as const,
  /**
   * The last validation of a batch on this device. It is the result of a
   * POST (never fetched by a query): see useImportValidation.
   */
  validation: (batchId: string) => [...IMPORTS_QUERY_ROOT, 'validation', batchId] as const,
}
