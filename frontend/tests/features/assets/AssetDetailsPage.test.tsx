// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssetDetailsPage } from '@/features/assets'
import type { AssetDetails } from '@/features/assets/types/asset.types'
import { failure, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { ASSIGNED_SERVER, LEGACY_LAPTOP, RETIRED_MONITOR, withHistory } from '../../support/assetFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ASSET_VIEWER_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

function detailsApi(
  asset: AssetDetails,
  onWrite?: (request: RecordedApiRequest) => StubbedApiResponse | undefined,
): RecordedApiRequest[] {
  return stubApi((request) => {
    if (request.method === 'GET' && request.path === `/assets/${asset.id}`) return success({ asset })
    if (request.method !== 'GET') return onWrite?.(request)
    return undefined
  })
}

const renderDetails = (asset: AssetDetails, session = ADMIN_SESSION) =>
  renderWithAppProviders(<AssetDetailsPage />, { session, path: '/assets/:assetId', url: `/assets/${asset.id}` })

const writes = (requests: RecordedApiRequest[]) => requests.filter((request) => request.method !== 'GET')

describe('asset details (mocked API)', () => {
  it('shows identification, equipment, purchase and placement in labelled sections', async () => {
    detailsApi(withHistory(LEGACY_LAPTOP))
    renderDetails(withHistory(LEGACY_LAPTOP))
    expect(await screen.findByRole('heading', { level: 1, name: 'LAP-2024-0001' })).toBeTruthy()
    const identification = screen.getByText('Identification').closest('[data-slot="card"]') as HTMLElement
    expect(within(identification).getByText('Asset name').nextSibling?.textContent).toBe('emP-LAP001')
    expect(within(identification).getByText('Serial number').nextSibling?.textContent).toBe('5CG2340XYZ')
    expect(within(identification).getByText('Category').nextSibling?.textContent).toBe('Laptops (prefix LAP)')
    expect(screen.getByText('15 Mar 2024')).toBeTruthy()
    expect(screen.getByText('Information Technology')).toBeTruthy()
    expect(screen.getByText('Head Office')).toBeTruthy()
    expect(screen.getByText('No completed assignments are recorded for this asset.')).toBeTruthy()
    expect(screen.queryByText('asset-internal-1')).toBeNull()
  })

  it('shows the current employee holder and the completed assignments', async () => {
    const server = withHistory(ASSIGNED_SERVER, [
      {
        id: 'asg-1',
        assignedAt: '2025-01-05T10:00:00.000Z',
        returnedAt: '2025-06-30T10:00:00.000Z',
        employee: { id: 'emp-2', firstName: 'Kofi', lastName: 'Asare', employeeNumber: null },
      },
    ])
    detailsApi(server)
    renderDetails(server)
    const holder = await screen.findByRole('link', { name: 'Ama Mensah (No. GH-0042)' })
    expect(holder.getAttribute('href')).toBe('/employees/emp-1')
    expect(screen.getByRole('link', { name: 'Kofi Asare' })).toBeTruthy()
    expect(screen.getByText('Assigned assets must be returned before they can be retired or disposed.')).toBeTruthy()
  })

  it('edits only the changed field and keeps an assigned asset’s department and location', async () => {
    const server = withHistory(ASSIGNED_SERVER)
    const requests = detailsApi(server, () => success({ asset: { ...ASSIGNED_SERVER, notes: 'Rack 4' } }))
    const { user } = renderDetails(server)
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit asset' })
    expect(within(dialog).getByText('SVR-2025-0003')).toBeTruthy()
    expect(within(dialog).queryByRole('combobox', { name: /Department/ })).toBeNull()
    expect(within(dialog).getByText(/Set by the asset’s current assignment/)).toBeTruthy()
    await user.type(within(dialog).getByRole('textbox', { name: /Notes/ }), 'Rack 4')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]).toMatchObject({ method: 'PATCH', path: '/assets/asset-internal-2', body: { notes: 'Rack 4' } })
    // The asset is refetched after the change.
    await waitFor(() => expect(requests.filter((request) => request.path === '/assets/asset-internal-2' && request.method === 'GET').length).toBeGreaterThan(1))
  })

  it('shows a duplicate serial number on the serial number field', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    detailsApi(laptop, () => failure(409, 'An asset with this serial number already exists.'))
    const { user } = renderDetails(laptop)
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit asset' })
    const serial = within(dialog).getByRole('textbox', { name: /Serial number/ })
    await user.clear(serial)
    await user.type(serial, 'DUPLICATE-1')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await within(dialog).findByText('An asset with this serial number already exists.')).toBeTruthy()
    expect(serial.getAttribute('aria-invalid')).toBe('true')
  })

  it('shows backend validation errors on the matching fields', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    detailsApi(laptop, () => failure(400, 'Validation failed', { model: ['String must contain at most 150 character(s)'] }))
    const { user } = renderDetails(laptop)
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit asset' })
    await user.type(within(dialog).getByRole('textbox', { name: /Model/ }), ' X')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await within(dialog).findByText('String must contain at most 150 character(s)')).toBeTruthy()
  })

  it('retires an asset after confirmation and refreshes it', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    const requests = detailsApi(laptop, () => success({ asset: { ...LEGACY_LAPTOP, status: 'RETIRED' } }))
    const { user } = renderDetails(laptop)
    await user.click(await screen.findByRole('button', { name: 'Retire' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Retire this asset?' })
    expect(writes(requests)).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Retire asset' }))
    await waitFor(() => expect(writes(requests)[0]).toMatchObject({ method: 'PATCH', path: '/assets/asset-internal-1/retire' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('keeps the confirmation open with the backend’s reason when it rejects the change', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    detailsApi(laptop, () => failure(409, 'Asset must be returned before it can be disposed.'))
    const { user } = renderDetails(laptop)
    await user.click(await screen.findByRole('button', { name: 'Dispose' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Dispose of this asset?' })
    await user.click(within(dialog).getByRole('button', { name: 'Dispose of asset' }))
    expect(await within(dialog).findByText('Asset must be returned before it can be disposed.')).toBeTruthy()
  })

  it('offers no edit or retire for a retired asset, only disposal', async () => {
    detailsApi(withHistory(RETIRED_MONITOR))
    renderDetails(withHistory(RETIRED_MONITOR))
    await screen.findByRole('heading', { level: 1, name: 'MON-2023-0010' })
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Dispose' })).toBeTruthy()
  })

  it('offers no actions to a read-only user', async () => {
    detailsApi(withHistory(LEGACY_LAPTOP))
    renderDetails(withHistory(LEGACY_LAPTOP), ASSET_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1, name: 'LAP-2024-0001' })
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retire' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dispose' })).toBeNull()
    // Without the organisation permissions, related records are shown as text, not links.
    expect(screen.queryByRole('link', { name: 'Information Technology' })).toBeNull()
  })

  it('explains a missing asset', async () => {
    stubApi(() => failure(404, 'Asset not found.'))
    renderWithAppProviders(<AssetDetailsPage />, { session: ADMIN_SESSION, path: '/assets/:assetId', url: '/assets/missing' })
    expect(await screen.findByText('This asset was not found')).toBeTruthy()
  })
})
