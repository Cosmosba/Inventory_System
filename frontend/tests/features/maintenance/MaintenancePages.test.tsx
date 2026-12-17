// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AssetDetailsPage } from '@/features/assets'
import { AssetMaintenanceSection, MaintenanceDetailsPage, MaintenanceListPage } from '@/features/maintenance'
import type { MaintenanceRecord } from '@/features/maintenance/types/maintenance.types'
import { failure, paginated, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { ASSIGNED_SERVER, LEGACY_LAPTOP } from '../../support/assetFixtures'
import {
  CANCELLED_RECORD,
  IN_PROGRESS_RECORD,
  REPORTED_RECORD,
  RESOLVED_RECORD,
} from '../../support/maintenanceFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import {
  ADMIN_SESSION,
  ASSET_VIEWER_SESSION,
  IT_STAFF_SESSION,
  MAINTENANCE_CLOSER_SESSION,
  MAINTENANCE_VIEWER_SESSION,
} from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const RECORDS = [REPORTED_RECORD, IN_PROGRESS_RECORD, RESOLVED_RECORD, CANCELLED_RECORD]

function maintenanceApi(handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === '/maintenance') return paginated(RECORDS)
    const record = RECORDS.find((entry) => request.path === `/maintenance/${entry.id}`)
    if (request.method === 'GET' && record) return success({ record })
    if (request.method === 'GET' && request.path === '/assets') return paginated([LEGACY_LAPTOP])
    if (request.method === 'GET' && request.path === '/users') {
      return success({ users: [{ id: 'user-2', username: 'tech.lead', isActive: true, employee: { firstName: 'Esi', lastName: 'Owusu' } }], total: 1, page: 1, pageSize: 25, totalPages: 1 })
    }
    return undefined
  })
}

const gets = (requests: RecordedApiRequest[], path: string) =>
  requests.filter((request) => request.method === 'GET' && request.path === path)
const writes = (requests: RecordedApiRequest[]) => requests.filter((request) => request.method !== 'GET')

const renderList = (session = ADMIN_SESSION, url = '/maintenance') =>
  renderWithAppProviders(<MaintenanceListPage />, { session, path: '/maintenance', url })
const renderDetails = (record: MaintenanceRecord, session = ADMIN_SESSION) =>
  renderWithAppProviders(<MaintenanceDetailsPage />, {
    session,
    path: '/maintenance/:maintenanceId',
    url: `/maintenance/${record.id}`,
  })

async function dataRows() {
  await screen.findByRole('link', { name: 'LAP-2024-0001 maintenance reported 10 Dec 2026' })
  return screen.getAllByRole('row').slice(1)
}

describe('maintenance register (mocked API)', () => {
  it('lists records with their asset, status, dates and cost, newest reported first', async () => {
    const requests = maintenanceApi()
    renderList()
    const [reported, progress, resolved, cancelled] = await dataRows()
    expect(within(reported!).getByText('Reported')).toBeTruthy()
    expect(within(reported!).getByText('emP-LAP001')).toBeTruthy()
    expect(within(progress!).getByText('In progress')).toBeTruthy()
    expect(within(progress!).getByText('45.50')).toBeTruthy()
    expect(within(progress!).getByText('Assigned to tech.lead')).toBeTruthy()
    expect(within(resolved!).getByText('Resolved')).toBeTruthy()
    expect(within(resolved!).getByText(/Resolved 4 Nov 2026/)).toBeTruthy()
    expect(within(cancelled!).getByText('Cancelled')).toBeTruthy()
    const query = gets(requests, '/maintenance')[0]!.query
    expect(query.get('sortBy')).toBe('reportedDate')
    expect(query.get('sortOrder')).toBe('desc')
    expect(query.has('status')).toBe(false)
  })

  it('searches, filters by status and sorts on the backend, keeping them in the URL', async () => {
    const requests = maintenanceApi()
    const { user, router } = renderList()
    await dataRows()
    await user.type(screen.getByRole('searchbox', { name: 'Search asset, problem or technician' }), 'screen{Enter}')
    await waitFor(() => expect(gets(requests, '/maintenance').at(-1)!.query.get('search')).toBe('screen'))
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'In progress' }))
    await waitFor(() => expect(gets(requests, '/maintenance').at(-1)!.query.get('status')).toBe('IN_PROGRESS'))
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))
    await user.click(await screen.findByRole('option', { name: 'Resolved, newest first' }))
    await waitFor(() => expect(gets(requests, '/maintenance').at(-1)!.query.get('sortBy')).toBe('resolvedDate'))
    const params = router.state.location.search
    expect(params).toContain('status=IN_PROGRESS')
    expect(params).toContain('search=screen')
    expect(params).toContain('sortBy=resolvedDate')
  })

  it('sends a page change and an asset filter from the URL to the backend', async () => {
    const requests = maintenanceApi((request) =>
      request.method === 'GET' && request.path === '/maintenance'
        ? paginated(RECORDS, Number(request.query.get('page') ?? 1), 20, 45)
        : request.method === 'GET' && request.path === `/assets/${LEGACY_LAPTOP.id}`
          ? success({ asset: LEGACY_LAPTOP })
          : undefined,
    )
    const { user } = renderList(ADMIN_SESSION, `/maintenance?assetId=${LEGACY_LAPTOP.id}`)
    await dataRows()
    expect(gets(requests, '/maintenance')[0]!.query.get('assetId')).toBe(LEGACY_LAPTOP.id)
    expect(await screen.findByRole('combobox', { name: 'Filter by asset' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /next/i }))
    await waitFor(() => expect(gets(requests, '/maintenance').at(-1)!.query.get('page')).toBe('2'))
  })

  it('shows the empty states, with clearing filters when filtered', async () => {
    maintenanceApi((request) => (request.method === 'GET' && request.path === '/maintenance' ? paginated([]) : undefined))
    const { user } = renderList(ADMIN_SESSION, '/maintenance?status=CANCELLED')
    expect(await screen.findByText('No maintenance records match')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('No maintenance records yet')).toBeTruthy()
  })

  it('shows a load failure with a retry', async () => {
    let attempts = 0
    maintenanceApi((request) => {
      if (request.method === 'GET' && request.path === '/maintenance') {
        attempts += 1
        return attempts === 1 ? failure(400, 'Validation failed') : paginated(RECORDS)
      }
      return undefined
    })
    const { user } = renderList()
    expect(await screen.findByText('Validation failed')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /try again|retry/i }))
    await dataRows()
  })

  it('gives a maintenance.view-only user no report button and only "view" row actions', async () => {
    const requests = maintenanceApi()
    const { user } = renderList(MAINTENANCE_VIEWER_SESSION)
    const [reported] = await dataRows()
    expect(screen.queryByRole('button', { name: 'Report maintenance' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by asset' })).toBeNull()
    await user.click(within(reported!).getByRole('button', { name: /Actions for/ }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(['View record'])
    expect(writes(requests)).toHaveLength(0)
  })
})

describe('reporting maintenance (mocked API)', () => {
  it('validates before sending, offers only available assets, then opens the new record', async () => {
    const created = { ...REPORTED_RECORD, id: 'mnt-new' }
    const requests = maintenanceApi((request) =>
      request.method === 'POST' && request.path === '/maintenance' ? success({ record: created }, 201) : undefined,
    )
    const { user, router } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Report maintenance' }))
    const dialog = await screen.findByRole('dialog', { name: 'Report maintenance' })
    await user.click(within(dialog).getByRole('button', { name: 'Report maintenance' }))
    expect(await within(dialog).findByText('Select the asset that needs maintenance.')).toBeTruthy()
    expect(within(dialog).getByText('Describe the problem.')).toBeTruthy()
    expect(writes(requests)).toHaveLength(0)

    await user.click(within(dialog).getByRole('combobox', { name: 'Asset' }))
    await user.click(await screen.findByRole('option', { name: /LAP-2024-0001/ }))
    expect(gets(requests, '/assets')[0]!.query.get('status')).toBe('AVAILABLE')
    await user.type(within(dialog).getByRole('textbox', { name: 'Problem' }), '  Fan is very loud  ')
    await user.type(within(dialog).getByRole('textbox', { name: /Technician/ }), 'Kwame Ofori')
    await user.click(within(dialog).getByRole('combobox', { name: /Assigned to/ }))
    await user.click(await screen.findByRole('option', { name: /tech.lead/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Report maintenance' }))

    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    const body = writes(requests)[0]!.body as Record<string, unknown>
    expect(body).toMatchObject({
      assetId: LEGACY_LAPTOP.id,
      problemDescription: 'Fan is very loud',
      technician: 'Kwame Ofori',
      assignedToUserId: 'user-2',
    })
    expect(body.reportedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(body).not.toHaveProperty('notes')
    await waitFor(() => expect(router.state.location.pathname).toBe('/maintenance/mnt-new'))
  })

  it('shows the backend’s rejection of an asset that is no longer available on the asset field', async () => {
    maintenanceApi((request) =>
      request.method === 'POST' && request.path === '/maintenance'
        ? failure(409, 'Asset cannot enter maintenance. Current status: ASSIGNED.')
        : undefined,
    )
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: 'Report maintenance' }))
    const dialog = await screen.findByRole('dialog', { name: 'Report maintenance' })
    await user.click(within(dialog).getByRole('combobox', { name: 'Asset' }))
    await user.click(await screen.findByRole('option', { name: /LAP-2024-0001/ }))
    await user.type(within(dialog).getByRole('textbox', { name: 'Problem' }), 'Broken hinge')
    await user.click(within(dialog).getByRole('button', { name: 'Report maintenance' }))
    expect(await within(dialog).findByText(/Current status: ASSIGNED\. Choose another asset\./)).toBeTruthy()
  })

  it('does not offer the responsible-user picker without users.view (IT staff), and never asks for users', async () => {
    const requests = maintenanceApi()
    const { user } = renderList(IT_STAFF_SESSION)
    await user.click(await screen.findByRole('button', { name: 'Report maintenance' }))
    const dialog = await screen.findByRole('dialog', { name: 'Report maintenance' })
    expect(within(dialog).queryByRole('combobox', { name: /Assigned to/ })).toBeNull()
    expect(gets(requests, '/users')).toHaveLength(0)
  })
})

describe('maintenance record page (mocked API)', () => {
  it('shows the problem, work, dates, responsibility and the asset with a link', async () => {
    maintenanceApi()
    renderDetails(IN_PROGRESS_RECORD)
    expect(await screen.findByRole('heading', { level: 1, name: 'Maintenance of LAP-2024-0009' })).toBeTruthy()
    expect(screen.getByText('Screen flickers after a few minutes')).toBeTruthy()
    expect(screen.getByText('Display cable reseated')).toBeTruthy()
    expect(screen.getAllByText('45.50').length).toBeGreaterThan(0)
    expect(screen.getByText('tech.lead')).toBeTruthy()
    expect(screen.getByText('Kwame Ofori')).toBeTruthy()
    expect(screen.getByText('11 Dec 2026')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'LAP-2024-0009' }).getAttribute('href')).toBe('/assets/asset-internal-9')
    // In progress: no "start work", but edit, resolve and cancel.
    expect(screen.queryByRole('button', { name: 'Start work' })).toBeNull()
    for (const name of ['Edit details', 'Resolve', 'Cancel record']) expect(screen.getByRole('button', { name })).toBeTruthy()
  })

  it('starts work after confirmation with PATCH status IN_PROGRESS and refreshes the affected data', async () => {
    const requests = maintenanceApi((request) =>
      request.method === 'PATCH' ? success({ record: { ...REPORTED_RECORD, status: 'IN_PROGRESS' } }) : undefined,
    )
    const { user, queryClient } = renderDetails(REPORTED_RECORD)
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    await user.click(await screen.findByRole('button', { name: 'Start work' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(writes(requests)).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Start work' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]).toMatchObject({ method: 'PATCH', path: `/maintenance/${REPORTED_RECORD.id}`, body: { status: 'IN_PROGRESS' } })
    await waitFor(() => {
      const roots = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey))
      expect(roots).toEqual(expect.arrayContaining(['["maintenance"]', '["assets"]', '["reports"]']))
    })
  })

  it('edits only the changed fields', async () => {
    const requests = maintenanceApi((request) => (request.method === 'PATCH' ? success({ record: IN_PROGRESS_RECORD }) : undefined))
    const { user } = renderDetails(IN_PROGRESS_RECORD)
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit maintenance record' })
    const cost = within(dialog).getByRole('textbox', { name: /Repair cost/ })
    await user.clear(cost)
    await user.type(cost, '60')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({ repairCost: 60 })
  })

  it('resolves after a review, sending the condition and only changed fields, then reports the asset’s actual state', async () => {
    let resolved = false
    const requests = maintenanceApi((request) => {
      if (request.method === 'PATCH' && request.path.endsWith('/resolve')) {
        resolved = true
        // The response's asset is read before the asset update, as in the backend.
        return success({ record: { ...REPORTED_RECORD, status: 'RESOLVED' } })
      }
      if (request.method === 'GET' && request.path === `/maintenance/${REPORTED_RECORD.id}` && resolved) {
        return success({
          record: { ...REPORTED_RECORD, status: 'RESOLVED', resolvedDate: '2026-12-17T00:00:00.000Z', asset: { ...REPORTED_RECORD.asset, status: 'AVAILABLE', condition: 'FAIR' } },
        })
      }
      return undefined
    })
    const { user } = renderDetails(REPORTED_RECORD)
    await user.click(await screen.findByRole('button', { name: 'Resolve' }))
    const dialog = await screen.findByRole('dialog', { name: 'Resolve maintenance' })
    await user.click(within(dialog).getByRole('combobox', { name: /Asset condition after the work/ }))
    await user.click(await screen.findByRole('option', { name: 'Fair' }))
    await user.type(within(dialog).getByRole('textbox', { name: /Work performed/ }), 'Panel replaced')
    await user.type(within(dialog).getByRole('textbox', { name: /Repair cost/ }), '150')
    await user.click(within(dialog).getByRole('button', { name: 'Review resolution' }))
    const review = await screen.findByRole('dialog', { name: 'Confirm the resolution' })
    expect(writes(requests)).toHaveLength(0)
    await user.click(within(review).getByRole('button', { name: 'Confirm resolution' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({ resolvedCondition: 'FAIR', repairDescription: 'Panel replaced', repairCost: 150 })
    // The page shows the refetched state: resolved, the asset Available with its new condition; no actions left.
    expect(await screen.findByText('Available')).toBeTruthy()
    expect(screen.getAllByText('Resolved').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
  })

  it('cancels with a confirmation, keeping the notes when they are not changed, and shows a conflict', async () => {
    const requests = maintenanceApi((request) =>
      request.method === 'PATCH' && request.path.endsWith('/cancel')
        ? failure(409, 'Maintenance record is already closed.')
        : undefined,
    )
    const { user } = renderDetails(REPORTED_RECORD)
    await user.click(await screen.findByRole('button', { name: 'Cancel record' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel maintenance record' })
    expect(within(dialog).getByRole('textbox', { name: /Notes/ })).toHaveProperty('value', 'Reported by the front desk')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel record' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({})
    expect(await within(dialog).findByText('Maintenance record is already closed.')).toBeTruthy()
  })

  it('offers no actions on a closed record, or to a user without the permissions', async () => {
    maintenanceApi()
    renderDetails(RESOLVED_RECORD)
    await screen.findByRole('heading', { level: 1, name: /Maintenance of/ })
    for (const name of ['Start work', 'Edit details', 'Resolve', 'Cancel record']) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('lets a maintenance.close-only user resolve and cancel, but not edit or start, and not link the asset without assets.view', async () => {
    maintenanceApi()
    const first = renderDetails(REPORTED_RECORD, MAINTENANCE_CLOSER_SESSION)
    await screen.findByRole('heading', { level: 1, name: /Maintenance of/ })
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel record' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start work' })).toBeNull()
    first.unmount()
    renderDetails(REPORTED_RECORD, MAINTENANCE_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1, name: /Maintenance of/ })
    expect(screen.queryByRole('link', { name: 'LAP-2024-0001' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Resolve' })).toBeNull()
  })

  it('explains a record that does not exist', async () => {
    stubApi(() => failure(404, 'Maintenance record not found.'))
    renderWithAppProviders(<MaintenanceDetailsPage />, {
      session: ADMIN_SESSION,
      path: '/maintenance/:maintenanceId',
      url: '/maintenance/missing',
    })
    expect(await screen.findByText(/not found/i)).toBeTruthy()
  })
})

describe('maintenance on the asset page (mocked API)', () => {
  const renderAsset = (asset: typeof LEGACY_LAPTOP, session = ADMIN_SESSION) =>
    renderWithAppProviders(<AssetDetailsPage renderMaintenanceSection={(details) => <AssetMaintenanceSection asset={details} />} />, {
      session,
      path: '/assets/:assetId',
      url: `/assets/${asset.id}`,
    })

  function assetApi(asset: typeof LEGACY_LAPTOP, records: MaintenanceRecord[]) {
    return stubApi((request) => {
      if (request.method === 'GET' && request.path === `/assets/${asset.id}`) return success({ asset: { ...asset, assignments: [] } })
      if (request.method === 'GET' && request.path === `/maintenance/asset/${asset.id}`) return success({ records })
      if (request.method === 'POST' && request.path === '/maintenance') return success({ record: { ...REPORTED_RECORD, id: 'mnt-new' } }, 201)
      return undefined
    })
  }

  it('lists the asset’s maintenance history and reports maintenance for an available asset', async () => {
    const requests = assetApi(LEGACY_LAPTOP, [RESOLVED_RECORD, CANCELLED_RECORD])
    const { user } = renderAsset(LEGACY_LAPTOP)
    const history = await screen.findByRole('list', { name: 'Maintenance records' })
    expect(within(history).getByRole('link', { name: 'Battery does not charge' }).getAttribute('href')).toBe('/maintenance/mnt-resolved')
    expect(within(history).getByText(/cost 120\.00/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Report maintenance' }))
    const dialog = await screen.findByRole('dialog', { name: 'Report maintenance' })
    expect(within(dialog).queryByRole('combobox', { name: 'Asset' })).toBeNull()
    await user.type(within(dialog).getByRole('textbox', { name: 'Problem' }), 'Fan noise')
    await user.click(within(dialog).getByRole('button', { name: 'Report maintenance' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toMatchObject({ assetId: LEGACY_LAPTOP.id, problemDescription: 'Fan noise' })
  })

  it('does not offer maintenance for an assigned asset and says why', async () => {
    assetApi(ASSIGNED_SERVER, [])
    renderAsset(ASSIGNED_SERVER)
    expect(await screen.findByText(/Record its return before sending it for maintenance/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Report maintenance' })).toBeNull()
    expect(await screen.findByText('This asset has no maintenance records.')).toBeTruthy()
  })

  it('shows no maintenance section, and requests nothing, without maintenance.view', async () => {
    const requests = assetApi(LEGACY_LAPTOP, [])
    renderAsset(LEGACY_LAPTOP, ASSET_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1, name: LEGACY_LAPTOP.assetTag })
    expect(screen.queryByText('Maintenance')).toBeNull()
    expect(requests.some((request) => request.path.startsWith('/maintenance'))).toBe(false)
  })
})
