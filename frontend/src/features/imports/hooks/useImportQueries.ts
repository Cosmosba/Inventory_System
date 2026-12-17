import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getImportBatchRow, getImportBatchSummary, listImportBatchRows, listImportBatches } from '../api/importApi'
import { importQueryKeys } from '../api/importQueryKeys'
import type { ImportBatchListParams, ImportRowListParams, ImportValidationResult } from '../types/import.types'

/** One page of import batches, newest first. The previous page stays visible while the next one loads. */
export function useImportBatchList(params: ImportBatchListParams) {
  return useQuery({
    queryKey: importQueryKeys.list(params),
    queryFn: ({ signal }) => listImportBatches(params, signal),
    placeholderData: keepPreviousData,
  })
}

/**
 * The batch and its row counts. Not polled: execution is synchronous, and
 * the page re-reads the batch after every action and on request.
 */
export function useImportBatchSummary(batchId: string) {
  return useQuery({
    queryKey: importQueryKeys.summary(batchId),
    queryFn: ({ signal }) => getImportBatchSummary(batchId, signal),
  })
}

export function useImportBatchRows(batchId: string, params: ImportRowListParams, enabled = true) {
  return useQuery({
    queryKey: importQueryKeys.rows(batchId, params),
    queryFn: ({ signal }) => listImportBatchRows(batchId, params, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** One row's original values, loaded when its details are opened. */
export function useImportBatchRow(batchId: string, rowId: string | null) {
  return useQuery({
    queryKey: importQueryKeys.row(batchId, rowId ?? ''),
    queryFn: ({ signal }) => getImportBatchRow(batchId, rowId ?? '', signal),
    enabled: rowId !== null,
  })
}

function neverFetched(): Promise<ImportValidationResult> {
  return Promise.reject(new Error('A validation result is produced by validating the batch, not fetched.'))
}

/**
 * The latest validation of the batch on this device, or undefined. The
 * backend keeps no validation results, so this is the answer of the last
 * POST …/validate made here (stored by useValidateImportBatch).
 */
export function useImportValidation(batchId: string): ImportValidationResult | undefined {
  const query = useQuery({
    queryKey: importQueryKeys.validation(batchId),
    queryFn: neverFetched,
    enabled: false,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
  })
  return query.data
}
