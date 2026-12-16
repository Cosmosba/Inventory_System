// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssetDetailsPage, type AssetAssignmentSectionRenderer } from '@/features/assets'
import type { AssetDetails } from '@/features/assets/types/asset.types'
import { AssetAssignmentSection } from '@/features/assignments'
import { failure, paginated, stubApi, success, type RecordedApiRequest } from '../../support/apiFetchStub'
import { ASSIGNED_SERVER, LEGACY_LAPTOP, withHistory } from '../../support/assetFixtures'
import { ACTIVE_EMPLOYEE_RECORD, OPEN_ASSIGNMENT, RETURNED_ASSIGNMENT } from '../../support/assignmentFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ASSET_VIEWER_SESSION } from '../../support/sessionFixtures'

/**
 * The asset page with the assignments section plugged in, as the app router
 * does. Component tests with a MOCKED API (fetch stub), not the real backend.
 */

const renderSection: AssetAssignmentSectionRenderer = (asset, fallback) => (
  <AssetAssignmentSection asset={asset} fallback={fallback} />
)

function assetPageApi(asset: AssetDetails, history: unknown[], post?: () => ReturnType<typeof success>) {
  return stubApi((request) => {
    if (request.method === 'GET' && request.path === `/assets/${asset.id}`) return success({ asset })
    if (request.method === 'GET' && request.path === `/assignments/asset/${asset.id}`) return success({ assignments: history })
    if (request.method === 'GET' && request.path === '/employees') return paginated([ACTIVE_EMPLOYEE_RECORD])
    if (request.method === 'GET' && request.path === '/locations') return paginated([])
    if (request.method === 'POST') return post?.()
    return undefined
  })
}

const renderPage = (asset: AssetDetails, session = ADMIN_SESSION) =>
  renderWithAppProviders(<AssetDetailsPage renderAssignmentSection={renderSection} />, {
    session,
    path: '/assets/:assetId',
    url: `/assets/${asset.id}`,
  })

const historyRequests = (requests: RecordedApiRequest[], assetId: string) =>
  requests.filter((request) => request.path === `/assignments/asset/${assetId}`)

describe('asset assignment section (mocked API)', () => {
  it('shows the complete history, open and returned, with previous recipients', async () => {
    const server = withHistory(ASSIGNED_SERVER)
    assetPageApi(server, [OPEN_ASSIGNMENT, RETURNED_ASSIGNMENT])
    renderPage(server)
    const history = await screen.findByRole('list', { name: 'Assignment history' })
    const items = within(history).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]!).getByText('Active')).toBeTruthy()
    expect(within(items[0]!).getByText(/– now/)).toBeTruthy()
    expect(within(items[1]!).getByText('Returned')).toBeTruthy()
    expect(within(items[1]!).getByRole('link', { name: 'Kofi Asare' })).toBeTruthy()
    expect(within(items[1]!).getByText('Good')).toBeTruthy()
    expect(screen.getByText('Every assignment of this asset, newest first (2).')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Open in the assignment list/ }).getAttribute('href')).toBe(
      '/assignments?assetId=asset-internal-2',
    )
    // An assigned asset can be returned but not assigned again.
    expect(screen.getByRole('button', { name: 'Return asset' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Assign asset' })).toBeNull()
  })

  it('assigns an available asset from its page and refreshes the asset and its history', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    const requests = assetPageApi(laptop, [], () =>
      success({ assignment: { ...OPEN_ASSIGNMENT, id: 'asg-new', asset: { ...OPEN_ASSIGNMENT.asset, id: laptop.id, assetTag: laptop.assetTag } } }, 201),
    )
    const { user } = renderPage(laptop)
    expect(await screen.findByText('This asset has never been assigned.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Assign asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assign asset' })
    // The asset is fixed: no asset picker.
    expect(within(dialog).queryByRole('combobox', { name: 'Asset' })).toBeNull()
    expect(within(dialog).getByText('LAP-2024-0001')).toBeTruthy()
    await user.click(within(dialog).getByRole('combobox', { name: 'Employee' }))
    await user.click(await screen.findByRole('option', { name: /Owusu, Esi/ }))
    await user.type(within(dialog).getByLabelText(/Expected return date/), '2026-12-31')
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    await waitFor(() => expect(requests.some((request) => request.method === 'POST')).toBe(true))
    expect(requests.find((request) => request.method === 'POST')!.body).toEqual({
      assetId: 'asset-internal-1',
      employeeId: 'emp-3',
      expectedReturnDate: '2026-12-31',
    })
    await waitFor(() => expect(historyRequests(requests, laptop.id).length).toBeGreaterThan(1))
    await waitFor(() =>
      expect(requests.filter((request) => request.path === `/assets/${laptop.id}`).length).toBeGreaterThan(1),
    )
  })

  it('reports an asset that is no longer available', async () => {
    const laptop = withHistory(LEGACY_LAPTOP)
    assetPageApi(laptop, [], () => failure(409, 'Asset is already assigned'))
    const { user } = renderPage(laptop)
    await user.click(await screen.findByRole('button', { name: 'Assign asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Assign asset' })
    await user.click(within(dialog).getByRole('combobox', { name: 'Employee' }))
    await user.click(await screen.findByRole('option', { name: /Owusu, Esi/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Assign asset' }))
    expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', 'Asset is already assigned')
  })

  it('shows a history load error with retry', async () => {
    const server = withHistory(ASSIGNED_SERVER)
    stubApi((request) => {
      if (request.path === `/assets/${server.id}`) return success({ asset: server })
      if (request.path === `/assignments/asset/${server.id}`) return failure(400, 'Invalid asset id')
      return undefined
    })
    renderPage(server)
    expect(await screen.findByText('The assignment history could not be loaded')).toBeTruthy()
    expect(screen.getByRole('button', { name: /retry|try again/i })).toBeTruthy()
  })

  it('falls back to the asset’s own recent history without assignments.view', async () => {
    const server = withHistory(ASSIGNED_SERVER, [
      {
        id: 'asg-1',
        assignedAt: '2025-01-05T10:00:00.000Z',
        returnedAt: '2025-06-30T10:00:00.000Z',
        employee: { id: 'emp-2', firstName: 'Kofi', lastName: 'Asare', employeeNumber: null },
      },
    ])
    const requests = assetPageApi(server, [])
    renderPage(server, ASSET_VIEWER_SESSION)
    expect(await screen.findByText('Assignment history')).toBeTruthy()
    expect(screen.queryByText('Assignments')).toBeNull()
    expect(historyRequests(requests, server.id)).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Return asset' })).toBeNull()
  })
})
