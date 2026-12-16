// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StockItemDetailsPage, StockListPage, StockMovementsPage } from '@/features/stock'
import { failure, paginated, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, STOCK_ISSUER_SESSION, STOCK_VIEWER_SESSION } from '../../support/sessionFixtures'
import {
  MICE,
  PATCH_CABLES,
  TONER,
  TONER_DETAILS,
  TONER_ISSUE,
  TONER_PURCHASE,
  tonerMovement,
} from '../../support/stockFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

function stockApi(handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method === 'GET' && request.path === '/stock') return paginated([PATCH_CABLES, TONER, MICE])
    if (request.method === 'GET' && request.path === '/stock/movements') return paginated([TONER_ISSUE, TONER_PURCHASE])
    if (request.method === 'GET' && request.path === `/stock/${TONER.id}`) return success({ stockItem: TONER_DETAILS })
    if (request.method === 'GET' && request.path === '/asset-categories') {
      return paginated([{ id: 'cat-consumables', name: 'Consumables', tagPrefix: null, isSerialized: false }])
    }
    if (request.method === 'GET' && (request.path === '/employees' || request.path === '/departments')) return paginated([])
    return undefined
  })
}

const gets = (requests: RecordedApiRequest[], path: string) =>
  requests.filter((request) => request.method === 'GET' && request.path === path)
const posts = (requests: RecordedApiRequest[]) => requests.filter((request) => request.method !== 'GET')

const renderList = (session = ADMIN_SESSION, url = '/stock') =>
  renderWithAppProviders(<StockListPage />, { session, path: '/stock', url })
const renderDetails = (session = ADMIN_SESSION) =>
  renderWithAppProviders(<StockItemDetailsPage />, { session, path: '/stock/:stockItemId', url: `/stock/${TONER.id}` })

async function dataRows() {
  await screen.findByRole('link', { name: 'HP 26A toner' })
  return screen.getAllByRole('row').slice(1)
}

describe('stock register (mocked API)', () => {
  it('shows quantities with units, minimums and stock levels', async () => {
    const requests = stockApi()
    renderList()
    const [cables, toner, mice] = await dataRows()
    // The level badge is rendered twice: in its own column (wide screens) and under the
    // balance (narrow screens); CSS shows one of them, jsdom renders both.
    expect(within(cables!).getAllByText('Low stock')).toHaveLength(2)
    expect(within(toner!).getAllByText('In stock')).toHaveLength(2)
    expect(within(toner!).getByText('cartridge')).toBeTruthy()
    expect(within(mice!).getAllByText('Out of stock')).toHaveLength(2)
    expect(within(toner!).getByRole('link', { name: 'HP 26A toner' }).getAttribute('href')).toBe('/stock/stock-toner')
    // The backend sorts by name only: no sort parameters are sent.
    expect(gets(requests, '/stock')[0]!.query.has('sortBy')).toBe(false)
  })

  it('filters by low stock and searches through the backend', async () => {
    const requests = stockApi()
    const { user } = renderList()
    await dataRows()
    await user.click(screen.getByRole('combobox', { name: 'Filter by stock level' }))
    await user.click(await screen.findByRole('option', { name: /Low stock/ }))
    await waitFor(() => expect(gets(requests, '/stock').at(-1)!.query.get('lowStock')).toBe('true'))
    await user.type(screen.getByRole('searchbox', { name: 'Search by name or SKU' }), 'toner{Enter}')
    await waitFor(() => expect(gets(requests, '/stock').at(-1)!.query.get('search')).toBe('toner'))
  })

  it('offers a read-only user no create button and only the view action', async () => {
    stockApi()
    const { user } = renderList(STOCK_VIEWER_SESSION)
    const [, toner] = await dataRows()
    expect(screen.queryByRole('button', { name: 'New stock item' })).toBeNull()
    // Without asset_categories.view there is no category filter.
    expect(screen.queryByRole('combobox', { name: 'Filter by category' })).toBeNull()
    await user.click(within(toner!).getByRole('button', { name: 'Actions for HP 26A toner' }))
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(['View item and movements'])
  })

  it('shows a load failure with a retry', async () => {
    let attempts = 0
    stubApi((request) => {
      if (request.path !== '/stock') return undefined
      attempts += 1
      // A non-retryable error, so the query does not retry on its own first.
      return attempts === 1 ? failure(400, 'Validation failed') : paginated([TONER])
    })
    const { user } = renderList()
    expect(await screen.findByText('The list could not be loaded')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('link', { name: 'HP 26A toner' })).toBeTruthy()
  })
})

describe('creating a stock item (mocked API)', () => {
  async function openCreate(handler: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
    const requests = stockApi(handler)
    const view = renderList()
    await dataRows()
    await view.user.click(screen.getByRole('button', { name: 'New stock item' }))
    const dialog = await screen.findByRole('dialog', { name: 'New stock item' })
    return { ...view, requests, dialog }
  }

  it('creates without a quantity, then records the opening balance as a positive adjustment', async () => {
    const created = { ...TONER, id: 'stock-new', currentQuantity: 0 }
    const { requests, dialog, user, router } = await openCreate((request) => {
      if (request.method === 'POST' && request.path === '/stock') return success({ stockItem: created }, 201)
      if (request.method === 'POST' && request.path === '/stock/stock-new/adjust') {
        return success({ movement: tonerMovement({ movementType: 'ADJUSTMENT', quantity: 12, quantityBefore: 0, quantityAfter: 12 }) }, 201)
      }
      if (request.method === 'GET' && request.path === '/stock/stock-new') return success({ stockItem: { ...created, _count: { stockMovements: 1 } } })
      return undefined
    })
    await user.type(within(dialog).getByRole('textbox', { name: 'Item name' }), 'HP 26A toner')
    await user.type(within(dialog).getByRole('textbox', { name: 'SKU' }), 'toner-hp-26a')
    await user.clear(within(dialog).getByRole('textbox', { name: 'Minimum quantity' }))
    await user.type(within(dialog).getByRole('textbox', { name: 'Minimum quantity' }), '5')
    await user.type(within(dialog).getByRole('textbox', { name: /Opening balance/ }), '12')
    await user.click(within(dialog).getByRole('button', { name: 'Create item' }))
    await waitFor(() => expect(posts(requests)).toHaveLength(2))
    const [create, adjust] = posts(requests)
    expect(create!.body).toEqual({ name: 'HP 26A toner', sku: 'TONER-HP-26A', unit: 'piece', minimumQuantity: 5 })
    expect(adjust!.path).toBe('/stock/stock-new/adjust')
    expect(adjust!.body).toEqual({ quantity: 12, reference: 'Opening balance' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/stock/stock-new'))
  })

  it('shows a duplicate SKU on the SKU field and records nothing else', async () => {
    const { requests, dialog, user } = await openCreate((request) =>
      request.method === 'POST' ? failure(409, 'A stock item with this SKU already exists.') : undefined,
    )
    await user.type(within(dialog).getByRole('textbox', { name: 'Item name' }), 'Toner')
    await user.type(within(dialog).getByRole('textbox', { name: 'SKU' }), 'TONER-HP-26A')
    await user.click(within(dialog).getByRole('button', { name: 'Create item' }))
    expect(await within(dialog).findByText('A stock item with this SKU already exists.')).toBeTruthy()
    expect(posts(requests)).toHaveLength(1)
  })

  it('validates before sending', async () => {
    const { requests, dialog, user } = await openCreate(() => undefined)
    await user.click(within(dialog).getByRole('button', { name: 'Create item' }))
    expect(await within(dialog).findByText('Enter the item name.')).toBeTruthy()
    expect(within(dialog).getByText('Enter the SKU (stock keeping unit code).')).toBeTruthy()
    expect(posts(requests)).toHaveLength(0)
  })
})

describe('stock item page (mocked API)', () => {
  it('shows the balance, the minimum and the movement ledger with signed changes', async () => {
    const requests = stockApi()
    renderDetails()
    expect(await screen.findByRole('heading', { level: 1, name: 'HP 26A toner' })).toBeTruthy()
    expect(screen.getByText('Minimum quantity').nextSibling?.textContent).toBe('5 cartridge')
    const ledger = await screen.findByRole('table', { name: 'Stock movements' })
    expect(await within(ledger).findByText('−2')).toBeTruthy()
    expect(within(ledger).getByText('+10')).toBeTruthy()
    expect(within(ledger).getByText('Ama Mensah (GH-0042) · Information Technology')).toBeTruthy()
    expect(within(ledger).getAllByText('From a purchase receipt').length).toBeGreaterThan(0)
    expect(gets(requests, '/stock/movements')[0]!.query.get('stockItemId')).toBe('stock-toner')
  })

  it('edits details without ever sending a quantity or the SKU', async () => {
    const requests = stockApi((request) =>
      request.method === 'PATCH' ? success({ stockItem: { ...TONER, minimumQuantity: 8 } }) : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit stock item' })
    expect(within(dialog).queryByRole('textbox', { name: 'SKU' })).toBeNull()
    expect(within(dialog).getByText('Use Issue, Return, Adjust or Dispose on the item\'s page to change the quantity.')).toBeTruthy()
    const minimum = within(dialog).getByRole('textbox', { name: 'Minimum quantity' })
    await user.clear(minimum)
    await user.type(minimum, '8')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(posts(requests)).toHaveLength(1))
    expect(posts(requests)[0]!.body).toEqual({ minimumQuantity: 8 })
  })

  it('issues through the issue endpoint and refreshes the item, ledger and dashboard', async () => {
    const requests = stockApi((request) =>
      request.method === 'POST' && request.path === `/stock/${TONER.id}/issue`
        ? success({ movement: tonerMovement({ quantity: -3, quantityBefore: 12, quantityAfter: 9 }) }, 201)
        : undefined,
    )
    const { user, queryClient } = renderDetails()
    queryClient.setQueryData(['reports', 'dashboard', {}], { cached: true })
    await user.click(await screen.findByRole('button', { name: 'Issue' }))
    const dialog = await screen.findByRole('dialog', { name: 'Issue stock' })
    await user.type(within(dialog).getByRole('textbox', { name: /Quantity/ }), '3')
    expect(within(dialog).getByText(/Balance after/).textContent).toContain('9 cartridge')
    await user.type(within(dialog).getByRole('textbox', { name: /Reference/ }), 'REQ-9')
    const detailsBefore = gets(requests, `/stock/${TONER.id}`).length
    const ledgerBefore = gets(requests, '/stock/movements').length
    await user.click(within(dialog).getByRole('button', { name: 'Issue' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Issue stock' })).toBeNull())
    expect(posts(requests)[0]!.body).toEqual({ quantity: 3, reference: 'REQ-9' })
    await waitFor(() => expect(gets(requests, `/stock/${TONER.id}`).length).toBeGreaterThan(detailsBefore))
    expect(gets(requests, '/stock/movements').length).toBeGreaterThan(ledgerBefore)
    expect(queryClient.getQueryState(['reports', 'dashboard', {}])!.isInvalidated).toBe(true)
  })

  it('stops an issue larger than the balance before sending it', async () => {
    const requests = stockApi()
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Issue' }))
    const dialog = await screen.findByRole('dialog', { name: 'Issue stock' })
    await user.type(within(dialog).getByRole('textbox', { name: /Quantity/ }), '13')
    await user.click(within(dialog).getByRole('button', { name: 'Issue' }))
    expect(await within(dialog).findByText('Only 12 cartridge in stock. The balance cannot go below zero.')).toBeTruthy()
    expect(posts(requests)).toHaveLength(0)
  })

  it('shows the backend’s insufficient-stock rejection (the balance changed meanwhile)', async () => {
    stockApi((request) =>
      request.method === 'POST' ? failure(409, 'Insufficient stock. Available: 1, requested: 2.') : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Issue' }))
    const dialog = await screen.findByRole('dialog', { name: 'Issue stock' })
    await user.type(within(dialog).getByRole('textbox', { name: /Quantity/ }), '2')
    await user.click(within(dialog).getByRole('button', { name: 'Issue' }))
    expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', 'Insufficient stock. Available: 1, requested: 2.')
  })

  it('reviews an adjustment before recording it as a signed quantity', async () => {
    const requests = stockApi((request) =>
      request.method === 'POST' && request.path === `/stock/${TONER.id}/adjust`
        ? success({ movement: tonerMovement({ movementType: 'ADJUSTMENT', quantity: -2, quantityAfter: 10 }) }, 201)
        : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Adjust' }))
    const dialog = await screen.findByRole('dialog', { name: 'Adjust stock' })
    await user.click(within(dialog).getByRole('combobox', { name: 'Adjustment' }))
    await user.click(await screen.findByRole('option', { name: /Decrease/ }))
    await user.type(within(dialog).getByRole('textbox', { name: /Quantity/ }), '2')
    await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Stock count')
    await user.click(within(dialog).getByRole('button', { name: 'Review' }))
    const review = await screen.findByRole('dialog', { name: 'Confirm: adjust stock' })
    expect(within(review).getByText('Balance after').nextSibling?.textContent).toBe('10 cartridge')
    expect(posts(requests)).toHaveLength(0)
    await user.click(within(review).getByRole('button', { name: 'Confirm adjustment' }))
    await waitFor(() => expect(posts(requests)).toHaveLength(1))
    expect(posts(requests)[0]!.body).toEqual({ quantity: -2, notes: 'Stock count' })
  })

  it('confirms a disposal through the dispose endpoint', async () => {
    const requests = stockApi((request) =>
      request.method === 'POST' && request.path === `/stock/${TONER.id}/dispose`
        ? success({ movement: tonerMovement({ movementType: 'DISPOSAL', quantity: -1, quantityAfter: 11 }) }, 201)
        : undefined,
    )
    const { user } = renderDetails()
    await user.click(await screen.findByRole('button', { name: 'Dispose' }))
    const dialog = await screen.findByRole('dialog', { name: 'Dispose of stock' })
    await user.type(within(dialog).getByRole('textbox', { name: /Quantity/ }), '1')
    await user.click(within(dialog).getByRole('button', { name: 'Review' }))
    await user.click(await screen.findByRole('button', { name: 'Confirm disposal' }))
    await waitFor(() => expect(posts(requests)).toHaveLength(1))
    expect(posts(requests)[0]!.path).toBe(`/stock/${TONER.id}/dispose`)
    expect(posts(requests)[0]!.body).toEqual({ quantity: 1 })
  })

  it('offers only the movements the user is permitted to record', async () => {
    stockApi()
    renderDetails(STOCK_ISSUER_SESSION)
    expect(await screen.findByRole('button', { name: 'Issue' })).toBeTruthy()
    for (const name of ['Return', 'Adjust', 'Dispose', 'Edit details']) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
  })

  it('reports a missing item', async () => {
    stubApi(() => failure(404, 'Stock item not found.'))
    renderDetails()
    expect(await screen.findByText('This stock item was not found')).toBeTruthy()
  })
})

describe('stock movement ledger (mocked API)', () => {
  it('filters by the real movement types and lists every item', async () => {
    const requests = stockApi()
    const { user } = renderWithAppProviders(<StockMovementsPage />, {
      session: ADMIN_SESSION,
      path: '/stock/movements',
      url: '/stock/movements',
    })
    expect((await screen.findAllByRole('link', { name: 'HP 26A toner' })).length).toBe(2)
    await user.click(screen.getByRole('combobox', { name: 'Filter by movement type' }))
    const options = (await screen.findAllByRole('option')).map((option) => option.textContent)
    expect(options).toEqual(['All movement types', 'Purchase receipt', 'Issue', 'Return', 'Adjustment', 'Disposal'])
    await user.click(screen.getByRole('option', { name: 'Disposal' }))
    await waitFor(() => expect(gets(requests, '/stock/movements').at(-1)!.query.get('movementType')).toBe('DISPOSAL'))
  })
})
