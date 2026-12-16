import type { PurchaseDetails, PurchaseItem } from '@/features/purchasing/types/purchase.types'

/** Purchase records shaped like the /api/purchases responses. Fixtures only: no real records. */

export const VENDOR_RECORD = {
  id: 'vendor-1',
  name: 'Accra Office Supplies',
  contactName: 'Kofi Asante',
  email: 'sales@vendor.example',
  phone: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

export const LAPTOP_LINE: PurchaseItem = {
  id: 'pi-laptops',
  description: 'Dell Latitude 5440',
  assetCategoryId: 'cat-laptops',
  stockItemId: null,
  quantity: 3,
  unitCost: '1250.00',
  totalCost: '3750.00',
  quantityReceived: 0,
  createdAt: '2026-03-01T09:00:00.000Z',
  assetCategory: { id: 'cat-laptops', name: 'Laptops', tagPrefix: 'LAP', isSerialized: true },
  stockItem: null,
}

export const TONER_LINE: PurchaseItem = {
  id: 'pi-toner',
  description: 'HP 26A toner',
  assetCategoryId: null,
  stockItemId: 'stock-toner',
  quantity: 10,
  unitCost: '45.50',
  totalCost: '455.00',
  quantityReceived: 0,
  createdAt: '2026-03-01T09:00:00.000Z',
  assetCategory: null,
  stockItem: { id: 'stock-toner', name: 'HP 26A toner', sku: 'TONER-HP-26A', unit: 'cartridge' },
}

export const DRAFT_PURCHASE: PurchaseDetails = {
  id: 'po-draft',
  referenceNumber: 'PO-2026-014',
  vendorId: VENDOR_RECORD.id,
  purchaseDate: '2026-03-01T00:00:00.000Z',
  totalAmount: '4205.00',
  status: 'DRAFT',
  documentReference: 'Q-7781',
  notes: null,
  createdByUserId: 'user-1',
  createdAt: '2026-03-01T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  vendor: { id: VENDOR_RECORD.id, name: VENDOR_RECORD.name, isActive: true },
  purchaseItems: [LAPTOP_LINE, TONER_LINE],
  receipts: [],
}

/** Confirmed, with 1 of 3 laptops and 4 of 10 toners already received in one receipt. */
export const PARTLY_RECEIVED_PURCHASE: PurchaseDetails = {
  ...DRAFT_PURCHASE,
  id: 'po-partial',
  referenceNumber: 'PO-2026-011',
  status: 'CONFIRMED',
  purchaseItems: [
    { ...LAPTOP_LINE, quantityReceived: 1 },
    { ...TONER_LINE, quantityReceived: 4 },
  ],
  receipts: [
    {
      id: 'rcpt-1',
      purchaseId: 'po-partial',
      receivedByUserId: 'user-1',
      receivedAt: '2026-03-05T14:00:00.000Z',
      documentReference: 'DN-5501',
      notes: 'First delivery',
      createdAt: '2026-03-05T14:00:00.000Z',
      receivedBy: { id: 'user-1', username: 'store.keeper' },
      receiptItems: [
        {
          id: 'ri-1',
          purchaseItemId: LAPTOP_LINE.id,
          quantityReceived: 1,
          createdAt: '2026-03-05T14:00:00.000Z',
          purchaseItem: { id: LAPTOP_LINE.id, description: LAPTOP_LINE.description, assetCategoryId: 'cat-laptops', stockItemId: null },
        },
        {
          id: 'ri-2',
          purchaseItemId: TONER_LINE.id,
          quantityReceived: 4,
          createdAt: '2026-03-05T14:00:00.000Z',
          purchaseItem: { id: TONER_LINE.id, description: TONER_LINE.description, assetCategoryId: null, stockItemId: 'stock-toner' },
        },
      ],
    },
  ],
}

export const RECEIVED_PURCHASE: PurchaseDetails = {
  ...DRAFT_PURCHASE,
  id: 'po-received',
  referenceNumber: 'PO-2026-002',
  status: 'RECEIVED',
  purchaseItems: [
    { ...LAPTOP_LINE, quantityReceived: 3 },
    { ...TONER_LINE, quantityReceived: 10 },
  ],
}

export const CANCELLED_PURCHASE: PurchaseDetails = {
  ...DRAFT_PURCHASE,
  id: 'po-cancelled',
  referenceNumber: 'PO-2026-003',
  status: 'CANCELLED',
}
