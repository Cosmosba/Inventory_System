import { describe, expect, it } from 'vitest'
import { getImportBatchActions, isLeaseExpired, validationAllowsExecution } from '@/features/imports/rules/importBatchRules'
import { getImportFileProblem, IMPORT_MAX_FILE_BYTES } from '@/features/imports/rules/importLimits'
import { BATCH_ID, batchSummary, FAILED_VALIDATION, validationPreview } from '../../support/importFixtures'

const NOW = new Date('2026-12-10T10:00:00.000Z')
const VALID = { preview: validationPreview(), validatedAt: NOW.toISOString() }
const INVALID = { preview: FAILED_VALIDATION, validatedAt: NOW.toISOString() }

describe('import file checks (before upload)', () => {
  it('accepts an .xlsx workbook within the size limits', () => {
    expect(getImportFileProblem({ name: 'Assets.XLSX', size: 5000 })).toBeNull()
  })

  it('rejects other formats, oversized and empty files', () => {
    expect(getImportFileProblem({ name: 'assets.xls', size: 5000 })).toMatch(/\.xlsx/)
    expect(getImportFileProblem({ name: 'assets.csv', size: 5000 })).toMatch(/\.xlsx/)
    expect(getImportFileProblem({ name: 'assets.xlsx', size: IMPORT_MAX_FILE_BYTES + 1 })).toMatch(/10 MB/)
    expect(getImportFileProblem({ name: 'assets.xlsx', size: 99 })).toMatch(/too small/)
  })
})

describe('import batch actions', () => {
  it('requires this page’s own passing validation before a PENDING batch can be imported', () => {
    const batch = batchSummary()
    expect(getImportBatchActions(batch, { mayExecute: true, validation: undefined, now: NOW })).toMatchObject({
      canValidate: true,
      canExecute: false,
      executeBlock: 'not-validated',
    })
    expect(getImportBatchActions(batch, { mayExecute: true, validation: INVALID, now: NOW })).toMatchObject({
      canExecute: false,
      executeBlock: 'validation-failed',
    })
    expect(getImportBatchActions(batch, { mayExecute: true, validation: VALID, now: NOW })).toMatchObject({
      canExecute: true,
      executeBlock: null,
    })
    // A result for another batch does not count.
    const other = { ...VALID, preview: validationPreview({ batchId: 'another-batch' }) }
    expect(getImportBatchActions(batch, { mayExecute: true, validation: other, now: NOW }).executeBlock).toBe('not-validated')
  })

  it('a header error never allows execution, even with canProceed', () => {
    expect(validationAllowsExecution(BATCH_ID, { preview: validationPreview({ status: 'HEADER_ERROR' }), validatedAt: '' })).toBe(false)
  })

  it('offers nothing without imports.execute', () => {
    const actions = getImportBatchActions(batchSummary(), { mayExecute: false, validation: VALID, now: NOW })
    expect(actions).toMatchObject({ canValidate: false, canExecute: false, executeBlock: 'no-permission', canRetry: false, canResume: false })
  })

  it('imports the remaining rows of a PENDING_RETRY batch without a new validation', () => {
    const actions = getImportBatchActions(batchSummary({ status: 'PENDING_RETRY', executionAttempts: 1 }), {
      mayExecute: true,
      validation: undefined,
      now: NOW,
    })
    expect(actions).toMatchObject({ canValidate: false, canExecute: true, attemptsLeft: 2 })
  })

  it('resets a FAILED batch only while attempts remain', () => {
    expect(getImportBatchActions(batchSummary({ status: 'FAILED', executionAttempts: 2 }), { mayExecute: true, validation: undefined, now: NOW }).canRetry).toBe(true)
    expect(getImportBatchActions(batchSummary({ status: 'FAILED', executionAttempts: 3 }), { mayExecute: true, validation: undefined, now: NOW }).canRetry).toBe(false)
  })

  it('treats COMPLETED_WITH_ERRORS and COMPLETED as final', () => {
    for (const status of ['COMPLETED', 'COMPLETED_WITH_ERRORS'] as const) {
      expect(getImportBatchActions(batchSummary({ status }), { mayExecute: true, validation: VALID, now: NOW })).toMatchObject({
        canValidate: false,
        canExecute: false,
        canRetry: false,
        canResume: false,
        executeBlock: null,
      })
    }
  })

  it('offers to resume an IN_PROGRESS batch only once its lease has expired', () => {
    const running = batchSummary({ status: 'IN_PROGRESS', leaseExpiresAt: '2026-12-10T10:03:00.000Z', executionAttempts: 1 })
    const stalled = batchSummary({ status: 'IN_PROGRESS', leaseExpiresAt: '2026-12-10T09:55:00.000Z', executionAttempts: 1 })
    expect(isLeaseExpired(running, NOW)).toBe(false)
    expect(isLeaseExpired(stalled, NOW)).toBe(true)
    expect(getImportBatchActions(running, { mayExecute: true, validation: undefined, now: NOW })).toMatchObject({ isRunning: true, canResume: false })
    expect(getImportBatchActions(stalled, { mayExecute: true, validation: undefined, now: NOW })).toMatchObject({ isRunning: false, canResume: true })
  })
})
