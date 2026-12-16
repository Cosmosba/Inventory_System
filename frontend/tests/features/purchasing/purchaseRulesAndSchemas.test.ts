import { describe, expect, it } from 'vitest'
import type { PurchasePermissions } from '@/features/purchasing/hooks/usePurchasePermissions'
import { getAvailablePurchaseActions, getReceivingProgress } from '@/features/purchasing/rules/purchaseRules'
import {
  getEmptyPurchaseLine,
  getLineTotal,
  getPurchaseFormDefaults,
  getPurchaseTotal,
  purchaseFormSchema,
  toCreatePurchaseRequest,
  toUpdatePurchaseRequest,
} from '@/features/purchasing/schemas/purchaseFormSchema'
import {
  getReceiveFormDefaults,
  getReceiveSummary,
  receivePurchaseFormSchema,
  toReceivePurchaseRequest,
} from '@/features/purchasing/schemas/receivePurchaseFormSchema'
import {
  CANCELLED_PURCHASE,
  DRAFT_PURCHASE,
  PARTLY_RECEIVED_PURCHASE,
  RECEIVED_PURCHASE,
} from '../../support/purchaseFixtures'

const ALL: PurchasePermissions = {
  view: true,
  create: true,
  update: true,
  updateDraft: true,
  confirm: true,
  cancel: true,
  receive: true,
  assetLines: true,
  stockLines: true,
  viewVendors: true,
  createVendor: true,
  viewStock: true,
  viewAssets: true,
}
const NONE: PurchasePermissions = Object.fromEntries(Object.keys(ALL).map((key) => [key, false])) as unknown as PurchasePermissions

describe('purchase lifecycle rules', () => {
  it('offers the actions each status allows', () => {
    expect(getAvailablePurchaseActions(DRAFT_PURCHASE, ALL)).toEqual({ edit: true, confirm: true, cancel: true, receive: false })
    expect(getAvailablePurchaseActions(PARTLY_RECEIVED_PURCHASE, ALL)).toEqual({
      edit: true,
      confirm: false,
      // Something has been received: the backend refuses to cancel (HAS_RECEIPTS).
      cancel: false,
      receive: true,
    })
    expect(getAvailablePurchaseActions({ ...PARTLY_RECEIVED_PURCHASE, purchaseItems: DRAFT_PURCHASE.purchaseItems }, ALL).cancel).toBe(true)
    expect(getAvailablePurchaseActions(RECEIVED_PURCHASE, ALL)).toEqual({ edit: false, confirm: false, cancel: false, receive: false })
    expect(getAvailablePurchaseActions(CANCELLED_PURCHASE, ALL)).toEqual({ edit: false, confirm: false, cancel: false, receive: false })
  })

  it('offers nothing without the permissions', () => {
    expect(getAvailablePurchaseActions(DRAFT_PURCHASE, NONE)).toEqual({ edit: false, confirm: false, cancel: false, receive: false })
    expect(getAvailablePurchaseActions(PARTLY_RECEIVED_PURCHASE, NONE).receive).toBe(false)
    // A confirmed purchase's notes may be edited without the pickers a draft needs.
    expect(getAvailablePurchaseActions(PARTLY_RECEIVED_PURCHASE, { ...NONE, update: true }).edit).toBe(true)
    expect(getAvailablePurchaseActions(DRAFT_PURCHASE, { ...NONE, update: true }).edit).toBe(false)
  })

  it('sums ordered, received and outstanding units', () => {
    expect(getReceivingProgress(PARTLY_RECEIVED_PURCHASE.purchaseItems)).toEqual({ ordered: 13, received: 5, outstanding: 8, openLines: 2 })
    expect(getReceivingProgress(RECEIVED_PURCHASE.purchaseItems)).toEqual({ ordered: 13, received: 13, outstanding: 0, openLines: 0 })
  })
})

describe('purchase form', () => {
  const values = () => ({
    ...getPurchaseFormDefaults(),
    referenceNumber: ' PO-1 ',
    vendorId: 'vendor-1',
    purchaseDate: '2026-03-01',
    items: [
      { ...getEmptyPurchaseLine('asset'), assetCategoryId: 'cat-laptops', description: 'Laptop', quantity: '3', unitCost: '1250.50' },
      { ...getEmptyPurchaseLine('stock'), stockItemId: 'stock-toner', assetCategoryId: 'leftover', description: 'Toner', quantity: '10', unitCost: '0.1' },
    ],
  })

  it('requires the vendor, a date, the line target, a whole quantity and an amount', () => {
    const result = purchaseFormSchema.safeParse({
      ...getPurchaseFormDefaults(),
      purchaseDate: '2026-02-30',
      items: [{ ...getEmptyPurchaseLine('asset'), quantity: '0', unitCost: '12.345' }],
    })
    expect(result.success).toBe(false)
    const fields = result.error!.issues.map((issue) => issue.path.join('.'))
    expect(fields).toEqual(
      expect.arrayContaining([
        'referenceNumber',
        'vendorId',
        'purchaseDate',
        'items.0.description',
        'items.0.quantity',
        'items.0.unitCost',
        'items.0.assetCategoryId',
      ]),
    )
    expect(purchaseFormSchema.safeParse({ ...values(), items: [] }).success).toBe(false)
  })

  it('previews totals in exact cents', () => {
    expect(getLineTotal({ quantity: '3', unitCost: '0.1' })).toBe(0.3)
    expect(getPurchaseTotal(values().items)).toBe(3752.5)
    expect(getLineTotal({ quantity: '', unitCost: '1' })).toBeNull()
  })

  it('sends exactly one of assetCategoryId and stockItemId per line', () => {
    expect(purchaseFormSchema.safeParse(values()).success).toBe(true)
    expect(toCreatePurchaseRequest(values())).toEqual({
      referenceNumber: 'PO-1',
      vendorId: 'vendor-1',
      purchaseDate: '2026-03-01',
      items: [
        { description: 'Laptop', assetCategoryId: 'cat-laptops', quantity: 3, unitCost: 1250.5 },
        { description: 'Toner', stockItemId: 'stock-toner', quantity: 10, unitCost: 0.1 },
      ],
    })
  })

  it('sends only the document reference and notes for a confirmed purchase', () => {
    const edited = { ...getPurchaseFormDefaults(PARTLY_RECEIVED_PURCHASE), notes: 'Chase delivery', referenceNumber: 'CHANGED' }
    expect(toUpdatePurchaseRequest(PARTLY_RECEIVED_PURCHASE, edited)).toEqual({ notes: 'Chase delivery' })
  })

  it('sends the lines of a draft only when one changed, and then all of them', () => {
    const unchanged = getPurchaseFormDefaults(DRAFT_PURCHASE)
    expect(toUpdatePurchaseRequest(DRAFT_PURCHASE, unchanged)).toEqual({})
    const changed = { ...unchanged, items: unchanged.items.map((line, index) => (index === 1 ? { ...line, quantity: '12' } : line)) }
    const request = toUpdatePurchaseRequest(DRAFT_PURCHASE, changed)
    expect(request.items).toHaveLength(2)
    expect(request.items![1]).toEqual({ description: 'HP 26A toner', stockItemId: 'stock-toner', quantity: 12, unitCost: 45.5 })
  })
})

describe('receiving form', () => {
  const defaults = () => getReceiveFormDefaults(PARTLY_RECEIVED_PURCHASE.purchaseItems)

  it('starts with every outstanding line at no quantity, and requires at least one', () => {
    const values = defaults()
    expect(values.lines.map((line) => [line.purchaseItemId, line.outstanding])).toEqual([
      ['pi-laptops', 2],
      ['pi-toner', 6],
    ])
    const result = receivePurchaseFormSchema.safeParse(values)
    expect(result.success).toBe(false)
    expect(result.error!.issues[0]!.message).toBe('Enter a quantity for at least one line.')
  })

  it('rejects receiving more than is outstanding and non-whole quantities', () => {
    const values = defaults()
    values.lines[0]!.quantity = '3'
    values.lines[1]!.quantity = '1.5'
    const messages = receivePurchaseFormSchema.safeParse(values).error!.issues.map((issue) => issue.message)
    expect(messages).toEqual(expect.arrayContaining(['Only 2 outstanding on this line.', 'Enter a whole number.']))
  })

  it('checks serial numbers: at most one per unit, no duplicates in the receipt', () => {
    const values = defaults()
    values.lines[0]!.quantity = '1'
    values.lines[0]!.serialNumbers = 'SN1\nSN2'
    expect(receivePurchaseFormSchema.safeParse(values).error!.issues[0]!.message).toMatch(/2 serial numbers entered for 1 unit/)
    values.lines[0]!.quantity = '2'
    values.lines[0]!.serialNumbers = 'SN1\nsn1'
    expect(receivePurchaseFormSchema.safeParse(values).error!.issues[0]!.message).toBe('The serial number sn1 is entered more than once.')
  })

  it('sends only the lines being received, serial numbers only for asset lines and without blanks', () => {
    const values = defaults()
    values.lines[0]!.quantity = '2'
    values.lines[0]!.serialNumbers = ' SN1 \n\n'
    values.lines[1]!.quantity = ''
    values.documentReference = ' DN-77 '
    expect(receivePurchaseFormSchema.safeParse(values).success).toBe(true)
    expect(toReceivePurchaseRequest(values)).toEqual({
      lines: [{ purchaseItemId: 'pi-laptops', quantityReceived: 2, serialNumbers: ['SN1'] }],
      documentReference: 'DN-77',
    })
    values.lines[1]!.quantity = '6'
    values.lines[1]!.serialNumbers = 'ignored'
    expect(toReceivePurchaseRequest(values).lines[1]).toEqual({ purchaseItemId: 'pi-toner', quantityReceived: 6 })
    expect(getReceiveSummary(values)).toEqual({ lines: 2, units: 8, assets: 2, stockUnits: 6 })
  })
})
