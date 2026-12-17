import type { ImportBatch, ImportValidationResult } from '../types/import.types'
import { IMPORT_MAX_EXECUTION_ATTEMPTS } from './importLimits'

/**
 * Which batch operations the backend accepts, from its state rules
 * (importController.ts, importExecutionController.ts, importBatchService.ts,
 * importExecutionService.ts):
 *
 * - validate: PENDING batches only.
 * - execute: PENDING and PENDING_RETRY batches with fewer than 3 attempts; an
 *   IN_PROGRESS batch whose lease has expired (an interrupted execution) is
 *   resumed by the same request.
 * - retry: FAILED batches with fewer than 3 attempts (resets failed rows).
 * - COMPLETED and COMPLETED_WITH_ERRORS are final.
 *
 * The backend does not refuse to execute a batch that failed (or never ran)
 * validation: rows are then imported without their resolved references. The
 * frontend therefore offers execution of a PENDING batch only after a
 * validation on this page has returned canProceed.
 */

export type ImportExecuteBlock =
  | 'no-permission'
  | 'not-validated'
  | 'validation-failed'
  | 'attempts-exhausted'
  | 'not-executable'

export interface ImportBatchActions {
  canValidate: boolean
  /** Execute (PENDING / PENDING_RETRY). */
  canExecute: boolean
  /** Why execute is unavailable, when the batch is otherwise in an executable state. */
  executeBlock: ImportExecuteBlock | null
  /** Reset a FAILED batch for another attempt. */
  canRetry: boolean
  /** Resume an IN_PROGRESS batch whose execution lease has expired. */
  canResume: boolean
  /** IN_PROGRESS with a lease that has not expired: an execution is (or was very recently) running. */
  isRunning: boolean
  attemptsLeft: number
}

/** The batch's execution lease has expired: its executor stopped without finishing. */
export function isLeaseExpired(batch: Pick<ImportBatch, 'status' | 'leaseExpiresAt'>, now: Date): boolean {
  if (batch.status !== 'IN_PROGRESS' || !batch.leaseExpiresAt) return false
  const expiry = new Date(batch.leaseExpiresAt).getTime()
  return Number.isFinite(expiry) && expiry < now.getTime()
}

/** The validation result applies to this batch and allows execution. */
export function validationAllowsExecution(batchId: string, validation: ImportValidationResult | undefined): boolean {
  return (
    validation !== undefined &&
    validation.preview.batchId === batchId &&
    validation.preview.status === 'OK' &&
    validation.preview.canProceed
  )
}

export function getImportBatchActions(
  batch: ImportBatch,
  options: { mayExecute: boolean; validation: ImportValidationResult | undefined; now: Date },
): ImportBatchActions {
  const { mayExecute, validation, now } = options
  const attemptsLeft = Math.max(0, IMPORT_MAX_EXECUTION_ATTEMPTS - batch.executionAttempts)
  const executable = batch.status === 'PENDING' || batch.status === 'PENDING_RETRY'

  let executeBlock: ImportExecuteBlock | null = null
  if (!executable) executeBlock = 'not-executable'
  else if (!mayExecute) executeBlock = 'no-permission'
  else if (attemptsLeft === 0) executeBlock = 'attempts-exhausted'
  else if (batch.status === 'PENDING') {
    const ownValidation = validation?.preview.batchId === batch.id ? validation : undefined
    if (!ownValidation) executeBlock = 'not-validated'
    else if (!validationAllowsExecution(batch.id, ownValidation)) executeBlock = 'validation-failed'
  }

  const leaseExpired = isLeaseExpired(batch, now)
  return {
    canValidate: mayExecute && batch.status === 'PENDING',
    canExecute: executeBlock === null,
    executeBlock: executeBlock === 'not-executable' ? null : executeBlock,
    canRetry: mayExecute && batch.status === 'FAILED' && attemptsLeft > 0,
    canResume: mayExecute && leaseExpired,
    isRunning: batch.status === 'IN_PROGRESS' && !leaseExpired,
    attemptsLeft,
  }
}

/** Rows that will be (or were) processed: pending rows are those still to be imported. */
export function hasRowsNeedingAttention(batch: { failedRows: number; skippedRows?: number }): boolean {
  return batch.failedRows > 0 || (batch.skippedRows ?? 0) > 0
}
