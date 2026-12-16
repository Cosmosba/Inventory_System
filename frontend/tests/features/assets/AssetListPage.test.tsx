// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssetListPage } from '@/features/assets'
import { failure, paginated, stubApi, success, type RecordedApiRequest } from '../../support/apiFetchStub'
import { ASSIGNED_SERVER, LEGACY_LAPTOP, RETIRED_MONITOR } from '../../support/assetFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ASSET_VIEWER_SESSION, IT_STAFF_SESSION } from '../../support/sessionFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const LAPTOPS_CATEGORY = { id: 'cat-laptops', name: 'Laptops', tagPrefix: 'LAP', isSerialized: true }

function assetsApi(handler?: (request: RecordedApiRequest) => ReturnType<typeof success> | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === '/assets') {
      return paginated([LEGACY_LAPTOP, ASSIGNED_SERVER, RETIRED_MONITOR])
    }
    if (request.method === 'GET' && request.path === '/asset-categories') return paginated([LAPTOPS_CATEGORY])
    return undefined
  })
}

const assetRequests = (requests: RecordedApiRequest[]) =>
  requests.filter((request) => request.method === 'GET' && request.path === '/assets')

const renderList = (session = ADMIN_SESSION, url = '/assets') =>
  renderWithAppProviders(<AssetListPage />, { session, path: '/assets', url })

describe('asset register (mocked API)', () => {
  it('shows the asset tag, name and serial number as separate values, with readable status and condition', async () => {
    assetsApi()
    renderList()
    const tagLink = await screen.findByRole('link', { name: 'LAP-2024-0001' })
    const row = tagLink.closest('tr')!
    expect(within(row).getByText('emP-LAP001')).toBeTruthy()
    expect(within(row).getByText('5CG2340XYZ')).toBeTruthy()
    expect(within(row).getByText('HP EliteBook 840 G9')).toBeTruthy()
    expect(within(row).getByText('Available')).toBeTruthy()
    expect(within(row).getByText('Good')).toBeTruthy()
    // The internal id is only used for the link.
    expect(tagLink.getAttribute('href')).toBe('/assets/asset-internal-1')
    expect(screen.queryByText('asset-internal-1')).toBeNull()
  })

  it('tells an employee holder apart from a department holder', async () => {
    assetsApi()
    renderList()
    const serverRow = (await screen.findByRole('link', { name: 'SVR-2025-0003' })).closest('tr')!
    expect(within(serverRow).getByText('Employee:', { exact: false })).toBeTruthy()
    expect(within(serverRow).getByText(/Ama Mensah/)).toBeTruthy()
    const laptopRow = screen.getByRole('link', { name: 'LAP-2024-0001' }).closest('tr')!
    expect(within(laptopRow).getByText('Department:', { exact: false })).toBeTruthy()
    expect(within(laptopRow).getByText(/Information Technology/)).toBeTruthy()
  })

  it('searches on the backend and returns to page 1', async () => {
    const requests = assetsApi()
    const { user, router } = renderList(ADMIN_SESSION, '/assets?page=3')
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    expect(assetRequests(requests)[0]?.query.get('page')).toBe('3')
    await user.type(screen.getByRole('searchbox', { name: 'Search assets' }), 'emP-LAP{Enter}')
    await waitFor(() => expect(assetRequests(requests).at(-1)?.query.get('search')).toBe('emP-LAP'))
    expect(assetRequests(requests).at(-1)?.query.get('page')).toBe('1')
    expect(router.state.location.search).toBe('?search=emP-LAP')
  })

  it('sends the status filter to the backend and keeps it in the URL', async () => {
    const requests = assetsApi()
    const { user, router } = renderList()
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'Under maintenance' }))
    await waitFor(() => expect(assetRequests(requests).at(-1)?.query.get('status')).toBe('UNDER_MAINTENANCE'))
    expect(router.state.location.search).toBe('?status=UNDER_MAINTENANCE')
  })

  it('passes category, department and location filters from the URL to the backend', async () => {
    const requests = assetsApi((request) =>
      request.path === '/asset-categories/cat-laptops' ? success({ category: LAPTOPS_CATEGORY }) : undefined,
    )
    renderList(ADMIN_SESSION, '/assets?categoryId=cat-laptops&locationId=loc-1&departmentId=dept-1')
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    const query = assetRequests(requests)[0]!.query
    expect(query.get('categoryId')).toBe('cat-laptops')
    expect(query.get('locationId')).toBe('loc-1')
    expect(query.get('departmentId')).toBe('dept-1')
    // The category filter is labelled by name, loaded by id.
    expect(await screen.findByRole('combobox', { name: 'Filter by category' })).toHaveProperty('textContent', 'Laptops')
  })

  it('sorts on the backend', async () => {
    const requests = assetsApi()
    const { user, router } = renderList()
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    expect(assetRequests(requests)[0]?.query.get('sortBy')).toBe('createdAt')
    expect(assetRequests(requests)[0]?.query.get('sortOrder')).toBe('desc')
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))
    await user.click(await screen.findByRole('option', { name: 'Asset tag (A–Z)' }))
    await waitFor(() => expect(assetRequests(requests).at(-1)?.query.get('sortBy')).toBe('assetTag'))
    expect(assetRequests(requests).at(-1)?.query.get('sortOrder')).toBe('asc')
    expect(router.state.location.search).toBe('?sortBy=assetTag&sortOrder=asc')
  })

  it('ignores a status or sort in the URL that the backend does not accept', async () => {
    const requests = assetsApi()
    renderList(ADMIN_SESSION, '/assets?status=LOST&sortBy=price')
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    expect(assetRequests(requests)[0]?.query.has('status')).toBe(false)
    expect(assetRequests(requests)[0]?.query.get('sortBy')).toBe('createdAt')
  })

  it('offers each action only with its permission and when the asset status allows it', async () => {
    assetsApi()
    const { user } = renderList(IT_STAFF_SESSION)
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    expect(screen.getByRole('button', { name: 'Register asset' })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Actions for LAP-2024-0001' }))
    let menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'View details',
      'Edit details',
      'Retire',
      'Dispose',
    ])
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Actions for SVR-2025-0003' }))
    menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['View details', 'Edit details'])
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'Actions for MON-2023-0010' }))
    menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['View details', 'Dispose'])
  })

  it('gives a read-only user no register, edit or lifecycle controls, and no filters they cannot use', async () => {
    const requests = assetsApi()
    const { user } = renderList(ASSET_VIEWER_SESSION)
    await screen.findByRole('link', { name: 'LAP-2024-0001' })
    expect(screen.queryByRole('button', { name: 'Register asset' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by category' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by department' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by location' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Actions for LAP-2024-0001' }))
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['View details'])
    expect(requests.every((request) => request.method === 'GET' && request.path === '/assets')).toBe(true)
  })

  it('explains an empty register, and an empty result with a way to clear the filters', async () => {
    stubApi((request) => (request.path === '/assets' ? paginated([]) : undefined))
    const first = renderList()
    expect(await screen.findByText('No assets yet')).toBeTruthy()
    first.unmount()

    stubApi((request) => (request.path === '/assets' ? paginated([]) : undefined))
    const { user, router } = renderList(ADMIN_SESSION, '/assets?search=nothing&status=DISPOSED')
    expect(await screen.findByText('No assets match')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('shows a load error with a retry', async () => {
    let attempts = 0
    stubApi((request) => {
      if (request.path !== '/assets') return undefined
      attempts += 1
      // A non-retryable error, so the query does not retry on its own first.
      return attempts === 1 ? failure(400, 'Validation failed') : paginated([LEGACY_LAPTOP])
    })
    const { user } = renderList()
    expect(await screen.findByText('The list could not be loaded')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'LAP-2024-0001' })).toBeTruthy()
  })
})
