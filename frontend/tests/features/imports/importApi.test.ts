import { describe, expect, it } from 'vitest'
import {
  createImportBatch,
  executeImportBatch,
  listImportBatches,
  validateImportBatch,
} from '@/features/imports/api/importApi'
import { ApiError } from '@/lib/api/apiError'
import { codedFailure, paginated, stubApi, success } from '../../support/apiFetchStub'
import { BATCH_ID, batchSummary, validationPreview, workbookFile } from '../../support/importFixtures'

/** API functions against a MOCKED fetch, checked against the backend contract read from the code. */

describe('import API (mocked fetch)', () => {
  it('uploads the workbook as multipart with the category first', async () => {
    const requests = stubApi(() => success({ batch: batchSummary() }, 201))
    const batch = await createImportBatch('serialized_assets', workbookFile())
    expect(batch.id).toBe(BATCH_ID)
    const [request] = requests
    expect(request!.method).toBe('POST')
    expect(request!.path).toBe('/imports/batches')
    const entries = [...request!.formData!.entries()]
    expect(entries.map(([key]) => key)).toEqual(['category', 'file'])
    expect(entries[0]![1]).toBe('serialized_assets')
    expect((entries[1]![1] as File).name).toBe('laptops-december.xlsx')
  })

  it('sends the upload-date filter as the bounds of whole local days', async () => {
    const requests = stubApi(() => paginated([]))
    await listImportBatches({ entityType: 'employees', status: 'FAILED', createdFrom: '2026-12-01', createdTo: '2026-12-10', page: 2, pageSize: 20 })
    const query = requests[0]!.query
    expect(query.get('entityType')).toBe('employees')
    expect(query.get('status')).toBe('FAILED')
    expect(new Date(query.get('createdAfter')!).getTime()).toBe(new Date(2026, 11, 1).getTime())
    expect(new Date(query.get('createdBefore')!).getTime()).toBe(new Date(2026, 11, 11).getTime() - 1)
    expect(query.get('page')).toBe('2')
  })

  it('returns a header-error validation (422 HEADER_ERROR) as a result, and throws other failures', async () => {
    const headerError = validationPreview({
      status: 'HEADER_ERROR',
      canProceed: false,
      headerIssues: [{ severity: 'ERROR', code: 'MISSING_REQUIRED_COLUMN', column: 'Name', message: 'Required column "Name" is missing.' }],
      rows: [],
    })
    stubApi(() => codedFailure(422, 'HEADER_ERROR', 'Workbook headers are invalid.', { data: headerError }))
    await expect(validateImportBatch(BATCH_ID)).resolves.toMatchObject({ status: 'HEADER_ERROR', canProceed: false })

    stubApi(() => codedFailure(409, 'BATCH_NOT_IN_PENDING_STATE', 'Batch is not pending.'))
    await expect(validateImportBatch(BATCH_ID)).rejects.toBeInstanceOf(ApiError)
  })

  it('maps every execute answer to an outcome, sending the request exactly once', async () => {
    const cases = [
      { response: success({ batchId: BATCH_ID, status: 'COMPLETED' }), kind: 'completed', status: 'COMPLETED' },
      {
        response: { status: 207, body: { success: true, code: 'COMPLETED_WITH_ERRORS', message: 'Some rows failed.', data: { batchId: BATCH_ID, status: 'COMPLETED_WITH_ERRORS' } } },
        kind: 'completed',
        status: 'COMPLETED_WITH_ERRORS',
      },
      { response: codedFailure(409, 'ALREADY_IN_PROGRESS', 'The batch is being imported.'), kind: 'rejected' },
      { response: codedFailure(409, 'MAX_ATTEMPTS_REACHED', 'No attempts left.'), kind: 'rejected' },
      { response: codedFailure(500, 'EXECUTION_ABORTED_CONFIRMED', 'The import stopped.'), kind: 'failed' },
      { response: codedFailure(500, 'EXECUTION_ABORTED_UNCERTAIN', 'State unknown.'), kind: 'uncertain' },
      { response: { status: 502, body: { success: false, message: 'Bad gateway' } }, kind: 'uncertain' },
    ] as const
    for (const testCase of cases) {
      const requests = stubApi(() => testCase.response)
      const outcome = await executeImportBatch(BATCH_ID)
      expect(outcome.kind).toBe(testCase.kind)
      if ('status' in testCase && outcome.kind === 'completed') expect(outcome.status).toBe(testCase.status)
      expect(requests).toHaveLength(1)
      expect(requests[0]!.path).toBe(`/imports/batches/${BATCH_ID}/execute`)
    }
  })

  it('reports a lost connection during execution as uncertain, not as a failure to retry', async () => {
    stubApi(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(executeImportBatch(BATCH_ID)).resolves.toMatchObject({ kind: 'uncertain' })
  })

  it('throws 401 and 403 so the session handling applies', async () => {
    stubApi(() => codedFailure(403, 'FORBIDDEN', 'Forbidden'))
    await expect(executeImportBatch(BATCH_ID)).rejects.toMatchObject({ status: 403 })
    stubApi(() => codedFailure(401, 'UNAUTHENTICATED', 'Sign in'))
    await expect(executeImportBatch(BATCH_ID)).rejects.toMatchObject({ status: 401 })
  })
})
