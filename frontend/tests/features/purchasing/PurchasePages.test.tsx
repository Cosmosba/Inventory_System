// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  EditPurchasePage,
  NewPurchasePage,
  PurchaseDetailsPage,
  PurchaseListPage,
  ReceivePurchasePage,
} from '@/features/purchasing'
import type { PurchaseDetails } from '@/features/purchasing/types/purchase.types'
import { failure, paginated, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import {
  CANCELLED_PURCHASE,
  DRAFT_PURCHASE,
  PARTLY_RECEIVED_PURCHASE,
  RECEIVED_PURCHASE,
  VENDOR_RECORD,
} from '../../support/purchaseFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, PURCHASE_RECEIVER_SESSION, PURCHASE_VIEWER_SESSION } from '../../support/sessionFixtures'
import { TONER } from '../../support/stockFixtures'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

const PURCHASES = [DRAFT_PURCHASE, PARTLY_RECEIVED_PURCHASE, RECEIVED_PURCHASE, CANCELLED_PURCHASE]

function purchasingApi(handler?: (request: RecordedApiRequest) => StubbedApiResponse | undefined) {
  return stubApi((request) => {
    const custom = handler?.(request)
    if (custom) return custom
    if (request.method !== 'GET') return undefined
    if (request.path === '/purchases') return paginated(PURCHASES)
    const purchase = PURCHASES.find((entry) => request.path === `/purchases/${entry.id}`)
    if (purchase) return success({ purchase })
    if (request.path === '/vendors') return paginated([VENDOR_RECORD])
    if (request.path === `/vendors/${VENDOR_RECORD.id}`) return success({ vendor: VENDOR_RECORD })
    if (request.path === '/asset-categories') {
      return paginated([{ id: 'cat-laptops', name: 'Laptops', tagPrefix: 'LAP', isSerialized: true }])
    }
    if (request.path === '/stock') return paginated([TONER])
    return undefined
  })
}

const gets = (requests: RecordedApiRequest[], path: string) =>
  requests.filter((request) => request.method === 'GET' && request.path === path)
const writes = (requests: RecordedApiRequest[]) => requests.filter((request) => request.method !== 'GET')

const renderDetails = (purchase: PurchaseDetails, session = ADMIN_SESSION) =>
  renderWithAppProviders(<PurchaseDetailsPage />, {
    session,
    path: '/purchasing/:purchaseId',
    url: `/purchasing/${purchase.id}`,
  })

const renderReceive = (purchase: PurchaseDetails, session = ADMIN_SESSION) =>
  renderWithAppProviders(<ReceivePurchasePage />, {
    session,
    path: '/purchasing/:purchaseId/receive',
    url: `/purchasing/${purchase.id}/receive`,
  })

describe('purchase register (mocked API)', () => {
  it('lists reference, vendor, status, receiving progress and totals, sorted by purchase date', async () => {
    const requests = purchasingApi()
    renderWithAppProviders(<PurchaseListPage />, { session: ADMIN_SESSION, path: '/purchasing', url: '/purchasing' })
    await screen.findByRole('link', { name: 'PO-2026-014' })
    const [draft, partial, received, cancelled] = screen.getAllByRole('row').slice(1)
    expect(within(draft!).getByText('Draft')).toBeTruthy()
    expect(within(draft!).getByText('Not yet ordered')).toBeTruthy()
    expect(within(draft!).getByText('4,205.00')).toBeTruthy()
    expect(within(partial!).getByText('Confirmed')).toBeTruthy()
    expect(within(partial!).getByText('5 of 13 received')).toBeTruthy()
    expect(within(received!).getByText('Received')).toBeTruthy()
    expect(within(cancelled!).getByText('Cancelled')).toBeTruthy()
    const query = gets(requests, '/purchases')[0]!.query
    expect([query.get('sortBy'), query.get('sortOrder')]).toEqual(['purchaseDate', 'desc'])
  })

  it('filters by status and sorts through the backend', async () => {
    const requests = purchasingApi()
    const { user } = renderWithAppProviders(<PurchaseListPage />, { session: ADMIN_SESSION, path: '/purchasing', url: '/purchasing' })
    await screen.findByRole('link', { name: 'PO-2026-014' })
    await user.click(screen.getByRole('combobox', { name: 'Filter by status' }))
    await user.click(await screen.findByRole('option', { name: 'Confirmed' }))
    await waitFor(() => expect(gets(requests, '/purchases').at(-1)!.query.get('status')).toBe('CONFIRMED'))
    await user.click(screen.getByRole('combobox', { name: 'Sort by' }))
    await user.click(await screen.findByRole('option', { name: 'Total, highest first' }))
    await waitFor(() => expect(gets(requests, '/purchases').at(-1)!.query.get('sortBy')).toBe('totalAmount'))
  })

  it('offers no new purchase without permission to create (and the pickers)', async () => {
    purchasingApi()
    renderWithAppProviders(<PurchaseListPage />, { session: PURCHASE_VIEWER_SESSION, path: '/purchasing', url: '/purchasing' })
    await screen.findByRole('link', { name: 'PO-2026-014' })
    expect(screen.queryByRole('link', { name: 'New purchase' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filter by vendor' })).toBeNull()
  })
})

describe('purchase details (mocked API)', () => {
  it('confirms a draft after the user agrees, and refreshes purchases and the dashboard', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'POST' && request.path === `/purchases/${DRAFT_PURCHASE.id}/confirm`
        ? success({ purchase: { ...DRAFT_PURCHASE, status: 'CONFIRMED' } })
        : undefined,
    )
    const { user, queryClient } = renderDetails(DRAFT_PURCHASE)
    queryClient.setQueryData(['reports', 'dashboard', {}], { cached: true })
    await user.click(await screen.findByRole('button', { name: 'Confirm purchase' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Confirm this purchase?' })
    expect(writes(requests)).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Confirm purchase' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.path).toBe('/purchases/po-draft/confirm')
    await waitFor(() => expect(queryClient.getQueryState(['reports', 'dashboard', {}])!.isInvalidated).toBe(true))
  })

  it('cancels a draft through the cancel endpoint and shows a rejection in the dialog', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'POST' ? failure(409, 'Cannot cancel a purchase that has already had items received.') : undefined,
    )
    const { user } = renderDetails(DRAFT_PURCHASE)
    await user.click(await screen.findByRole('button', { name: 'Cancel purchase' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Cancel this purchase?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel purchase' }))
    expect(await within(dialog).findByText('Cannot cancel a purchase that has already had items received.')).toBeTruthy()
    expect(writes(requests)[0]!.path).toBe('/purchases/po-draft/cancel')
  })

  it('shows ordered, received and outstanding quantities, progress and the receipt history', async () => {
    purchasingApi()
    renderDetails(PARTLY_RECEIVED_PURCHASE)
    expect(await screen.findByRole('heading', { level: 1, name: 'PO-2026-011' })).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Units received' }).getAttribute('aria-valuetext')).toBe('5 of 13 received')
    expect(screen.getByText('8 units outstanding on 2 lines.')).toBeTruthy()
    const lines = screen.getByRole('table', { name: 'Purchase lines' })
    const [laptops, toner] = within(lines).getAllByRole('row').slice(1)
    expect(within(laptops!).getAllByRole('cell').map((cell) => cell.textContent).slice(1, 4)).toEqual(['3', '1', '2'])
    expect(within(toner!).getAllByRole('cell').map((cell) => cell.textContent).slice(1, 4)).toEqual(['10 cartridge', '4', '6'])
    expect(within(toner!).getByRole('link', { name: 'HP 26A toner' }).getAttribute('href')).toBe('/stock/stock-toner')
    expect(screen.getByRole('link', { name: 'Receive items' }).getAttribute('href')).toBe('/purchasing/po-partial/receive')
    // Something was received: cancelling is not offered (the backend refuses it).
    expect(screen.queryByRole('button', { name: 'Cancel purchase' })).toBeNull()
    expect(screen.getByText('Received by store.keeper · DN-5501')).toBeTruthy()
    expect(screen.getByText(/1 asset registered/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Search the asset register' }).getAttribute('href')).toBe(
      '/assets?search=Dell+Latitude+5440&categoryId=cat-laptops',
    )
  })

  it('offers a viewer no actions', async () => {
    purchasingApi()
    renderDetails(DRAFT_PURCHASE, PURCHASE_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1 })
    for (const name of ['Confirm purchase', 'Cancel purchase']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
  })
})

describe('receiving (mocked API)', () => {
  async function fillReceipt(user: ReturnType<typeof renderReceive>['user']) {
    const laptops = await screen.findByRole('group', { name: 'Dell Latitude 5440' })
    await user.type(within(laptops).getByRole('textbox', { name: 'Receive now' }), '2')
    await user.type(within(laptops).getByRole('textbox', { name: /Serial numbers/ }), 'SN-A{Enter}SN-B')
    const toner = screen.getByRole('group', { name: 'HP 26A toner' })
    await user.type(within(toner).getByRole('textbox', { name: 'Receive now (cartridge)' }), '3')
    await user.type(screen.getByRole('textbox', { name: /Delivery note/ }), 'DN-6000')
  }

  it('reviews, then records one receipt through the receive endpoint and refreshes stock, assets and the dashboard', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'POST' && request.path === '/purchases/po-partial/receive'
        ? success({ receiptId: 'rcpt-2', receivedAt: '2026-03-06T10:00:00.000Z', fullyReceived: false }, 201)
        : undefined,
    )
    const { user, router, queryClient } = renderReceive(PARTLY_RECEIVED_PURCHASE)
    for (const key of [['stock', 'list', {}], ['assets', 'list', {}], ['reports', 'dashboard', {}]]) queryClient.setQueryData(key, { cached: true })
    await fillReceipt(user)
    await user.click(screen.getByRole('button', { name: 'Review receipt' }))
    expect(await screen.findByText('Confirm the receipt')).toBeTruthy()
    expect(screen.getByText('Assets to register').nextSibling?.textContent).toBe('2')
    expect(screen.getByText('Units added to stock').nextSibling?.textContent).toBe('3')
    expect(writes(requests)).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Confirm receipt' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/purchasing/po-partial'))
    expect(writes(requests)).toHaveLength(1)
    expect(writes(requests)[0]!.body).toEqual({
      lines: [
        { purchaseItemId: 'pi-laptops', quantityReceived: 2, serialNumbers: ['SN-A', 'SN-B'] },
        { purchaseItemId: 'pi-toner', quantityReceived: 3 },
      ],
      documentReference: 'DN-6000',
    })
    await waitFor(() => {
      for (const key of [['stock', 'list', {}], ['assets', 'list', {}], ['reports', 'dashboard', {}]]) {
        expect(queryClient.getQueryState(key)!.isInvalidated).toBe(true)
      }
    })
  })

  it('records a receipt only once, however often confirm is clicked', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'POST'
        ? success({ receiptId: 'rcpt-2', receivedAt: '2026-03-06T10:00:00.000Z', fullyReceived: true }, 201)
        : undefined,
    )
    const { user } = renderReceive(PARTLY_RECEIVED_PURCHASE)
    await user.click(await screen.findByRole('button', { name: 'Fill in everything outstanding' }))
    await user.click(screen.getByRole('button', { name: 'Review receipt' }))
    const confirm = await screen.findByRole('button', { name: 'Confirm receipt' })
    await user.dblClick(confirm)
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({
      lines: [
        { purchaseItemId: 'pi-laptops', quantityReceived: 2 },
        { purchaseItemId: 'pi-toner', quantityReceived: 6 },
      ],
    })
  })

  it('refuses more than is outstanding before sending', async () => {
    const requests = purchasingApi()
    const { user } = renderReceive(PARTLY_RECEIVED_PURCHASE)
    const laptops = await screen.findByRole('group', { name: 'Dell Latitude 5440' })
    await user.type(within(laptops).getByRole('textbox', { name: 'Receive now' }), '3')
    await user.click(screen.getByRole('button', { name: 'Review receipt' }))
    expect(await within(laptops).findByText('Only 2 outstanding on this line.')).toBeTruthy()
    expect(writes(requests)).toHaveLength(0)
  })

  it('returns to the lines with the backend’s rejection', async () => {
    purchasingApi((request) =>
      request.method === 'POST' ? failure(409, 'Cannot receive 2 units for item "Dell Latitude 5440". Remaining: 1.') : undefined,
    )
    const { user } = renderReceive(PARTLY_RECEIVED_PURCHASE)
    const laptops = await screen.findByRole('group', { name: 'Dell Latitude 5440' })
    await user.type(within(laptops).getByRole('textbox', { name: 'Receive now' }), '2')
    await user.click(screen.getByRole('button', { name: 'Review receipt' }))
    await user.click(await screen.findByRole('button', { name: 'Confirm receipt' }))
    expect(await screen.findByText('Cannot receive 2 units for item "Dell Latitude 5440". Remaining: 1.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Review receipt' })).toBeTruthy()
  })

  it('lets a user with only purchases.receive receive', async () => {
    purchasingApi()
    renderReceive(PARTLY_RECEIVED_PURCHASE, PURCHASE_RECEIVER_SESSION)
    expect(await screen.findByRole('button', { name: 'Review receipt' })).toBeTruthy()
  })

  it('explains that a draft is confirmed before receiving', async () => {
    purchasingApi()
    renderReceive(DRAFT_PURCHASE)
    expect(await screen.findByText('Confirm the purchase before receiving items.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Review receipt' })).toBeNull()
  })
})

describe('creating and editing purchases (mocked API)', () => {
  it('creates a draft with an asset line and a stock line', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'POST' && request.path === '/purchases' ? success({ purchase: DRAFT_PURCHASE }, 201) : undefined,
    )
    const { user, router } = renderWithAppProviders(<NewPurchasePage />, {
      session: ADMIN_SESSION,
      path: '/purchasing/new',
      url: '/purchasing/new',
    })
    await user.type(await screen.findByRole('textbox', { name: 'Purchase order reference' }), 'PO-2026-014')
    await user.click(screen.getByRole('combobox', { name: 'Vendor' }))
    await user.click(await screen.findByRole('option', { name: /Accra Office Supplies/ }))
    const line1 = screen.getByRole('group', { name: 'Line 1' })
    await user.click(within(line1).getByRole('combobox', { name: 'Asset category' }))
    await user.click(await screen.findByRole('option', { name: /Laptops/ }))
    await user.type(within(line1).getByRole('textbox', { name: 'Description' }), 'Dell Latitude 5440')
    await user.clear(within(line1).getByRole('textbox', { name: 'Quantity ordered' }))
    await user.type(within(line1).getByRole('textbox', { name: 'Quantity ordered' }), '3')
    await user.type(within(line1).getByRole('textbox', { name: 'Unit cost' }), '1250')
    await user.click(screen.getByRole('button', { name: 'Add stock line' }))
    const line2 = screen.getByRole('group', { name: 'Line 2' })
    await user.click(within(line2).getByRole('combobox', { name: 'Stock item' }))
    await user.click(await screen.findByRole('option', { name: /HP 26A toner/ }))
    // The description is taken from the stock item when left empty.
    expect(within(line2).getByRole('textbox', { name: 'Description' })).toHaveProperty('value', 'HP 26A toner')
    await user.clear(within(line2).getByRole('textbox', { name: 'Quantity ordered' }))
    await user.type(within(line2).getByRole('textbox', { name: 'Quantity ordered' }), '10')
    await user.type(within(line2).getByRole('textbox', { name: 'Unit cost' }), '45.5')
    expect(screen.getByText('4,205.00')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({
      referenceNumber: 'PO-2026-014',
      vendorId: 'vendor-1',
      purchaseDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      items: [
        { description: 'Dell Latitude 5440', assetCategoryId: 'cat-laptops', quantity: 3, unitCost: 1250 },
        { description: 'HP 26A toner', stockItemId: 'stock-toner', quantity: 10, unitCost: 45.5 },
      ],
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/purchasing/po-draft'))
  })

  it('sends nothing when a draft is saved unchanged', async () => {
    const requests = purchasingApi()
    const { user } = renderWithAppProviders(<EditPurchasePage />, {
      session: ADMIN_SESSION,
      path: '/purchasing/:purchaseId/edit',
      url: `/purchasing/${DRAFT_PURCHASE.id}/edit`,
    })
    await user.click(await screen.findByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Navigated elsewhere')).toBeTruthy()
    expect(writes(requests)).toHaveLength(0)
  })

  it('edits only the document reference and notes of a confirmed purchase', async () => {
    const requests = purchasingApi((request) =>
      request.method === 'PATCH' ? success({ purchase: PARTLY_RECEIVED_PURCHASE }) : undefined,
    )
    const { user } = renderWithAppProviders(<EditPurchasePage />, {
      session: ADMIN_SESSION,
      path: '/purchasing/:purchaseId/edit',
      url: `/purchasing/${PARTLY_RECEIVED_PURCHASE.id}/edit`,
    })
    expect(await screen.findByText(/This purchase is confirmed/)).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: 'Purchase order reference' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add stock line' })).toBeNull()
    await user.type(screen.getByRole('textbox', { name: /Notes/ }), 'Second delivery due Friday')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(writes(requests)).toHaveLength(1))
    expect(writes(requests)[0]!.body).toEqual({ notes: 'Second delivery due Friday' })
  })

  it('refuses to edit a received purchase', async () => {
    purchasingApi()
    renderWithAppProviders(<EditPurchasePage />, {
      session: ADMIN_SESSION,
      path: '/purchasing/:purchaseId/edit',
      url: `/purchasing/${RECEIVED_PURCHASE.id}/edit`,
    })
    expect(await screen.findByText('Received and cancelled purchases cannot be changed.')).toBeTruthy()
  })
})
