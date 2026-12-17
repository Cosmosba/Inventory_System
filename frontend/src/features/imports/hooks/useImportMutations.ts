import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  MAINTENANCE_QUERY_ROOT,
  PROCUREMENT_QUERY_ROOTS,
  invalidateOrganisationData,
} from '@/features/organisation-lookups'
import {
  createImportBatch,
  executeImportBatch,
  retryImportBatch,
  validateImportBatch,
} from '../api/importApi'
import { importQueryKeys, IMPORTS_QUERY_ROOT } from '../api/importQueryKeys'
import type { ImportCategory, ImportValidationResult } from '../types/import.types'

/**
 * An import creates records of every kind (assets, stock items, employees,
 * departments, locations, categories, vendors), so after one every list and
 * lookup that could show them is refreshed, as are the reports.
 */
export async function refreshAfterImportExecution(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: IMPORTS_QUERY_ROOT }),
    invalidateOrganisationData(queryClient),
    queryClient.invalidateQueries({ queryKey: PROCUREMENT_QUERY_ROOTS.vendors }),
    queryClient.invalidateQueries({ queryKey: PROCUREMENT_QUERY_ROOTS.purchases }),
    queryClient.invalidateQueries({ queryKey: MAINTENANCE_QUERY_ROOT }),
  ])
}

/** Uploads a workbook as a new batch. Never retried: a second click cannot create a second batch. */
export function useCreateImportBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ category, file }: { category: ImportCategory; file: File }) => createImportBatch(category, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: IMPORTS_QUERY_ROOT }),
  })
}

/** Validates a PENDING batch and keeps the result for the batch page. */
export function useValidateImportBatch() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (batchId: string) => validateImportBatch(batchId),
    onSuccess: (preview) => {
      const result: ImportValidationResult = { preview, validatedAt: new Date().toISOString() }
      queryClient.setQueryData(importQueryKeys.validation(preview.batchId), result)
    },
  })
}

/**
 * Executes a batch. The outcome (including an uncertain one) is returned, not
 * thrown, and the batch is always read again afterwards: the page shows what
 * the backend recorded, never an assumed result.
 */
export function useExecuteImportBatch(batchId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => executeImportBatch(batchId),
    onSettled: async () => {
      // The validation applied to the rows before this attempt; it is not reused.
      queryClient.removeQueries({ queryKey: importQueryKeys.validation(batchId) })
      await refreshAfterImportExecution(queryClient)
    },
  })
}

/** Resets a FAILED batch for another attempt. */
export function useRetryImportBatch(batchId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => retryImportBatch(batchId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: importQueryKeys.batch(batchId) }),
  })
}
