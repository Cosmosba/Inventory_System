// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ImportBatchDetailsPage, ImportBatchListPage, NewImportPage } from '@/features/imports'
import type { ImportBatchSummary, ImportValidationPreview } from '@/features/imports/types/import.types'
import {
  codedFailure,
  fileResponse,
  paginated,
  stubApi,
  success,
  type RecordedApiRequest,
  type StubbedApiResponse,
} from '../../support/apiFetchStub'
import { BATCH_ID, batchSummary, FAILED_VALIDATION, importRow, validationPreview, workbookFile } from '../../support/importFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, IMPORT_VIEWER_SESSION, IT_STAFF_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const BATCH_PATH = `/imports/batches/${BATCH_ID}`

interface ImportApiState {
  summary: ImportBatchSummary
  validation?: StubbedApiResponse
  execute?: StubbedApiResponse
  /** The batch as the server holds it after the execute request. */
  afterExecute?: ImportBatchSummary
}

function importApi(state: ImportApiState, handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === `${BATCH_PATH}/summary`) return success({ batch: state.summary })
    if (request.method === 'GET' && request.path === `${BATCH_PATH}/rows`) {
      return paginated([importRow(2), importRow(3), importRow(4)])
    }
    const rowMatch = /\/rows\/(row-\d+)$/.exec(request.path)
    if (request.method === 'GET' && rowMatch) return success({ row: importRow(Number(rowMatch[1]!.slice(4))) })
    if (request.method === 'POST' && request.path === `${BATCH_PATH}/validate`) return state.validation ?? success(validationPreview())
    if (request.method === 'POST' && request.path === `${BATCH_PATH}/execute`) {
      if (state.afterExecute) state.summary = state.afterExecute
      return state.execute ?? success({ batchId: BATCH_ID, status: 'COMPLETED' })
    }
    if (request.method === 'POST' && request.path === `${BATCH_PATH}/retry`) {
      state.summary = { ...state.summary, status: 'PENDING_RETRY', failedRows: 0, pendingRows: 1 }
      return success({ batch: state.summary, rowsReset: 1 })
    }
    return undefined
  })
}

const posts = (requests: RecordedApiRequest[], suffix: string) =>
  requests.filter((request) => request.method === 'POST' && request.path === `${BATCH_PATH}${suffix}`)

const renderDetails = (session = ADMIN_SESSION, url = `/imports/${BATCH_ID}`) =>
  renderWithAppProviders(<ImportBatchDetailsPage />, { session, path: '/imports/:batchId', url })

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:import-test')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
})

describe('import register (mocked API)', () => {
  it('lists batches newest first with their type, status and counts, and filters through the URL', async () => {
    const requests = stubApi((request) =>
      request.path === '/imports/batches'
        ? paginated([batchSummary({ status: 'COMPLETED_WITH_ERRORS', successfulRows: 2, failedRows: 1, pendingRows: 0 })])
        : undefined,
    )
    const { user, router } = renderWithAppProviders(<ImportBatchListPage />, { session: ADMIN_SESSION, path: '/imports', url: '/imports' })
    const link = await screen.findByRole('link', { name: /laptops-december\.xlsx, uploaded/ })
    expect(link.getAttribute('href')).toBe(`/imports/${BATCH_ID}`)
    const row = link.closest('tr')!
    expect(within(row).getByText('Completed with errors')).toBeTruthy()
    expect(within(row).getByText('Serialized assets')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'New import' })[0]!.getAttribute('href')).toBe('/imports/new')

    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(screen.getByRole('option', { name: 'Failed' }))
    await waitFor(() => expect(router.state.location.search).toContain('status=FAILED'))
    await waitFor(() => expect(requests.at(-1)!.query.get('status')).toBe('FAILED'))
  })

  it('offers no upload to a user who may only view imports', async () => {
    stubApi((request) => (request.path === '/imports/batches' ? paginated([batchSummary()]) : undefined))
    renderWithAppProviders(<ImportBatchListPage />, { session: IMPORT_VIEWER_SESSION, path: '/imports', url: '/imports' })
    await screen.findByRole('link', { name: /laptops-december\.xlsx/ })
    expect(screen.queryByRole('link', { name: 'New import' })).toBeNull()
  })
})

describe('import upload (mocked API)', () => {
  const renderUpload = (session = ADMIN_SESSION, url = '/imports/new') =>
    renderWithAppProviders(<NewImportPage />, { session, path: '/imports/new', url })

  it('uploads the workbook, checks its rows and opens the batch', async () => {
    const requests = stubApi((request) => {
      if (request.method === 'POST' && request.path === '/imports/batches') return success({ batch: batchSummary() }, 201)
      if (request.method === 'POST' && request.path === `${BATCH_PATH}/validate`) return success(validationPreview())
      return undefined
    })
    const { user, router } = renderUpload(ADMIN_SESSION, '/imports/new?category=serialized_assets')
    await user.upload(screen.getByLabelText('Workbook'), workbookFile())
    await user.click(screen.getByRole('button', { name: 'Upload and check' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/imports/${BATCH_ID}`))
    expect(requests.map((request) => `${request.method} ${request.path}`)).toEqual([
      'POST /imports/batches',
      `POST ${BATCH_PATH}/validate`,
    ])
    // Nothing is imported by uploading.
    expect(requests.some((request) => request.path.endsWith('/execute'))).toBe(false)
  })

  it('refuses a file that is not an .xlsx workbook before sending anything', async () => {
    const requests = stubApi(() => undefined)
    const { user } = renderUpload(ADMIN_SESSION, '/imports/new?category=employees')
    fireEvent.change(screen.getByLabelText('Workbook'), { target: { files: [new File(['a,b'.repeat(100)], 'employees.csv', { type: 'text/csv' })] } })
    await user.click(screen.getByRole('button', { name: 'Upload and check' }))
    expect(await screen.findByText(/Choose an Excel workbook \(\.xlsx\)/)).toBeTruthy()
    expect(requests).toHaveLength(0)
  })

  it('requires an import type', async () => {
    const requests = stubApi(() => undefined)
    const { user } = renderUpload()
    await user.upload(screen.getByLabelText('Workbook'), workbookFile())
    await user.click(screen.getByRole('button', { name: 'Upload and check' }))
    expect(await screen.findByText('Choose what the workbook contains.')).toBeTruthy()
    expect(requests).toHaveLength(0)
  })

  it('shows the server’s reason for refusing the file next to the file field', async () => {
    stubApi((request) =>
      request.path === '/imports/batches'
        ? codedFailure(422, 'TOO_MANY_ROWS', 'The workbook has 1,204 data rows; at most 1,000 can be imported at once.')
        : undefined,
    )
    const { user } = renderUpload(ADMIN_SESSION, '/imports/new?category=serialized_assets')
    await user.upload(screen.getByLabelText('Workbook'), workbookFile())
    await user.click(screen.getByRole('button', { name: 'Upload and check' }))
    expect(await screen.findByText(/at most 1,000 can be imported at once/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Upload and check' })).toHaveProperty('disabled', false)
  })

  it('sends one upload however quickly the button is pressed twice', async () => {
    const requests = stubApi((request) => {
      if (request.path === '/imports/batches') return success({ batch: batchSummary() }, 201)
      if (request.path.endsWith('/validate')) return success(validationPreview())
      return undefined
    })
    const { user } = renderUpload(ADMIN_SESSION, '/imports/new?category=serialized_assets')
    await user.upload(screen.getByLabelText('Workbook'), workbookFile())
    await user.dblClick(screen.getByRole('button', { name: 'Upload and check' }))
    await waitFor(() => expect(requests.some((request) => request.path.endsWith('/validate'))).toBe(true))
    expect(requests.filter((request) => request.path === '/imports/batches')).toHaveLength(1)
  })

  it('does not offer the upload without imports.execute', () => {
    stubApi(() => undefined)
    renderUpload(IMPORT_VIEWER_SESSION)
    expect(screen.getByText('You cannot upload imports')).toBeTruthy()
    expect(screen.queryByLabelText('Workbook')).toBeNull()
  })
})

describe('import batch validation and execution (mocked API)', () => {
  it('requires a passing validation before importing; rows with errors block the import', async () => {
    const requests = importApi({ summary: batchSummary(), validation: success(FAILED_VALIDATION) })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Check rows' }))
    expect(await screen.findByText('This batch cannot be imported')).toBeTruthy()
    expect(screen.getByText('1 row has errors.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Import \d/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Upload a corrected workbook' }).getAttribute('href')).toBe(
      '/imports/new?category=serialized_assets',
    )
    // Rows with errors are shown first; warnings are one filter away.
    const table = screen.getByRole('table', { name: 'Validation result of each row' })
    expect(within(table).getByText(/Serial number already exists/)).toBeTruthy()
    expect(within(table).queryByText(/Location not found/)).toBeNull()
    await user.click(screen.getByRole('combobox', { name: 'Show rows' }))
    await user.click(screen.getByRole('option', { name: 'Rows with warnings' }))
    expect(await within(table).findByText(/Location not found/)).toBeTruthy()
    expect(posts(requests, '/execute')).toHaveLength(0)
  })

  it('shows a header error with the columns that are wrong', async () => {
    importApi({
      summary: batchSummary(),
      validation: codedFailure(422, 'HEADER_ERROR', 'Headers invalid', {
        data: validationPreview({
          status: 'HEADER_ERROR',
          canProceed: false,
          blockedReason: 'The workbook is missing required columns.',
          headerIssues: [{ severity: 'ERROR', code: 'MISSING_REQUIRED_COLUMN', column: 'Serial Number', message: 'Required column "Serial Number" is missing.' }],
          rows: [],
        }),
      }),
    })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Check rows' }))
    expect(await screen.findByText(/columns do not match the serialized assets template/)).toBeTruthy()
    expect(screen.getByText(/Required column "Serial Number" is missing/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Import \d/ })).toBeNull()
  })

  it('imports after an explicit confirmation, sends the request once and shows the batch as read again', async () => {
    const state: ImportApiState = {
      summary: batchSummary(),
      afterExecute: batchSummary({ status: 'COMPLETED', successfulRows: 3, pendingRows: 0, executionAttempts: 1, completedAt: '2026-12-10T09:05:00.000Z' }),
    }
    const requests = importApi(state)
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Check rows' }))
    await user.click(await screen.findByRole('button', { name: 'Import 3 rows' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Import 3 rows?' })
    expect(within(dialog).getByText(/Imported records are not removed/)).toBeTruthy()
    expect(posts(requests, '/execute')).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Import now' }))
    expect(await screen.findByText('Import completed')).toBeTruthy()
    expect(await screen.findByText('3 of 3 rows imported.')).toBeTruthy()
    expect(posts(requests, '/execute')).toHaveLength(1)
    // A completed batch offers no further import.
    expect(screen.queryByRole('button', { name: /Import|Check/ })).toBeNull()
  })

  it('never repeats an import whose answer was lost: it reads the batch again and says the result is unknown', async () => {
    const state: ImportApiState = {
      summary: batchSummary(),
      execute: { status: 502, body: { success: false, message: 'Bad gateway' } },
      afterExecute: batchSummary({ status: 'IN_PROGRESS', successfulRows: 1, pendingRows: 2, executionAttempts: 1, leaseExpiresAt: '2099-01-01T00:00:00.000Z' }),
    }
    const requests = importApi(state)
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Check rows' }))
    await user.click(await screen.findByRole('button', { name: 'Import 3 rows' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Import now' }))
    const alert = await screen.findByText('The result of the import could not be confirmed')
    expect(alert).toBeTruthy()
    await waitFor(() => expect(screen.getByText(/it is now “Importing”, with 1 row imported/)).toBeTruthy())
    expect(screen.getByText(/Do not upload the workbook again/)).toBeTruthy()
    expect(posts(requests, '/execute')).toHaveLength(1)
    // The batch is still held by the (possibly running) import: nothing can be started.
    expect(screen.queryByRole('button', { name: /Resume|^Import/ })).toBeNull()
  })

  it('shows why the backend refused the import (409)', async () => {
    importApi({ summary: batchSummary(), execute: codedFailure(409, 'ALREADY_IN_PROGRESS', 'This batch is already being imported.') })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Check rows' }))
    await user.click(await screen.findByRole('button', { name: 'Import 3 rows' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Import now' }))
    expect(await screen.findByText('The batch could not be imported')).toBeTruthy()
    expect(screen.getByText('This batch is already being imported.')).toBeTruthy()
  })

  it('resets a failed batch after confirmation without importing anything', async () => {
    const requests = importApi({
      summary: batchSummary({ status: 'FAILED', successfulRows: 2, failedRows: 1, pendingRows: 0, executionAttempts: 1, executionError: 'Database connection lost.' }),
    })
    const { user } = renderDetails()
    expect(await screen.findByText('Database connection lost.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Reset failed rows for retry' }))
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Reset the failed rows?' })).getByRole('button', { name: 'Reset for retry' }))
    expect(await screen.findByRole('button', { name: 'Import the 1 remaining row' })).toBeTruthy()
    expect(posts(requests, '/retry')).toHaveLength(1)
    expect(posts(requests, '/execute')).toHaveLength(0)
  })

  it('offers no reset once the attempts are used up', async () => {
    importApi({ summary: batchSummary({ status: 'FAILED', failedRows: 1, pendingRows: 0, executionAttempts: 3 }) })
    renderDetails()
    expect(await screen.findByText(/no import attempts left/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reset failed rows for retry' })).toBeNull()
  })

  it('resumes an interrupted import only after its lease has expired', async () => {
    const requests = importApi({
      summary: batchSummary({ status: 'IN_PROGRESS', successfulRows: 1, pendingRows: 2, executionAttempts: 1, leaseExpiresAt: '2026-01-01T00:00:00.000Z' }),
      afterExecute: batchSummary({ status: 'COMPLETED', successfulRows: 3, pendingRows: 0, executionAttempts: 1 }),
    })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Resume the import' }))
    await user.click(within(await screen.findByRole('alertdialog', { name: 'Resume the interrupted import?' })).getByRole('button', { name: 'Resume import' }))
    expect(await screen.findByText('Import completed')).toBeTruthy()
    expect(posts(requests, '/execute')).toHaveLength(1)
  })

  it('offers nothing while an import holds the batch', async () => {
    importApi({ summary: batchSummary({ status: 'IN_PROGRESS', pendingRows: 2, executionAttempts: 1, leaseExpiresAt: '2099-01-01T00:00:00.000Z' }) })
    renderDetails()
    expect(await screen.findByText(/An import of this batch is running/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Resume|^Import|Reset/ })).toBeNull()
  })

  it('gives IT staff the same actions by permission (no role checks)', async () => {
    importApi({ summary: batchSummary() })
    renderDetails(IT_STAFF_SESSION)
    expect(await screen.findByRole('button', { name: 'Check rows' })).toBeTruthy()
  })

  it('shows a pending batch read-only to a user who may only view imports', async () => {
    const requests = importApi({ summary: batchSummary() })
    renderDetails(IMPORT_VIEWER_SESSION)
    expect(await screen.findByText(/requires the import permission/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Check rows|^Import/ })).toBeNull()
    expect(requests.every((request) => request.method === 'GET')).toBe(true)
  })
})

describe('historical import batches (mocked API)', () => {
  const finished = batchSummary({ status: 'COMPLETED_WITH_ERRORS', successfulRows: 2, failedRows: 1, pendingRows: 0, executionAttempts: 1 })

  it('lists rows from the backend page by page, with the page and result filter in the URL', async () => {
    const requests = importApi({ summary: finished })
    const { user, router } = renderDetails(ADMIN_SESSION, `/imports/${BATCH_ID}?rowPage=2&rowStatus=FAILED`)
    await screen.findByRole('button', { name: 'View row 2' })
    const rowRequest = requests.find((request) => request.path === `${BATCH_PATH}/rows`)!
    expect(rowRequest.query.get('page')).toBe('2')
    expect(rowRequest.query.get('status')).toBe('FAILED')
    await user.click(screen.getByRole('combobox', { name: 'Filter rows by result' }))
    await user.click(screen.getByRole('option', { name: 'Imported' }))
    await waitFor(() => expect(router.state.location.search).toBe('?rowStatus=SUCCESS'))
    // A finished batch can no longer be changed.
    expect(screen.getByText(/can no longer be changed/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Check|^Import|Reset|Resume/ })).toBeNull()
  })

  it('shows a row’s original values exactly as uploaded', async () => {
    importApi({ summary: finished })
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'View row 3' }))
    const dialog = await screen.findByRole('dialog', { name: 'Row 3' })
    expect(await within(dialog).findByText('SN-3')).toBeTruthy()
    expect(within(dialog).getByText('Laptop 3')).toBeTruthy()
  })

  it('downloads the failed rows as CSV with the backend’s file name', async () => {
    const requests = importApi({ summary: finished }, (request) =>
      request.path === `${BATCH_PATH}/errors.csv` ? fileResponse('row,error\n3,dup', 'import-errors-6a1f9a52.csv') : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Download failed rows (CSV)' }))
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1))
    const anchor = vi.mocked(HTMLAnchorElement.prototype.click).mock.contexts[0] as HTMLAnchorElement
    expect(anchor.download).toBe('import-errors-6a1f9a52.csv')
    expect(requests.filter((request) => request.path.endsWith('/errors.csv'))).toHaveLength(1)
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:import-test'))
  })

  it('reports a batch that does not exist', async () => {
    stubApi(() => codedFailure(404, 'NOT_FOUND', 'Import batch not found.'))
    renderDetails()
    expect(await screen.findByText(/not found|does not exist/i)).toBeTruthy()
  })
})

export type { ImportValidationPreview }
