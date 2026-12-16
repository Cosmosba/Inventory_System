/**
 * Purchase records as returned by /api/purchases
 * (server/src/services/purchaseService.ts: PURCHASE_SELECT,
 * PURCHASE_ITEM_SELECT and RECEIPT_SELECT). Monetary values are DECIMAL
 * columns, sent as strings (e.g. "1250.50"); purchase dates are calendar
 * dates sent as midnight UTC.
 */

export const PURCHASE_STATUSES = ['DRAFT', 'CONFIRMED', 'RECEIVED', 'CANCELLED'] as const
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number]

export interface PurchaseItem {
  id: string
  description: string
  /** Set for lines of individually tracked assets: receiving registers one asset per unit. */
  assetCategoryId: string | null
  /** Set for stock lines: receiving adds the units to the stock item's balance. */
  stockItemId: string | null
  quantity: number
  unitCost: string
  totalCost: string
  /** Cumulative over all receipts; never more than `quantity`. */
  quantityReceived: number
  createdAt: string
  assetCategory: { id: string; name: string; tagPrefix: string | null; isSerialized: boolean } | null
  stockItem: { id: string; name: string; sku: string; unit: string } | null
}

export interface Purchase {
  id: string
  referenceNumber: string
  vendorId: string
  purchaseDate: string
  /** The sum of the lines' totals, computed by the backend. */
  totalAmount: string
  status: PurchaseStatus
  documentReference: string | null
  notes: string | null
  createdByUserId: string | null
  createdAt: string
  updatedAt: string
  vendor: { id: string; name: string; isActive: boolean }
  purchaseItems: PurchaseItem[]
}

export interface PurchaseReceiptItem {
  id: string
  purchaseItemId: string
  quantityReceived: number
  createdAt: string
  purchaseItem: { id: string; description: string; assetCategoryId: string | null; stockItemId: string | null }
}

export interface PurchaseReceipt {
  id: string
  purchaseId: string
  receivedByUserId: string
  receivedAt: string
  documentReference: string | null
  notes: string | null
  createdAt: string
  receivedBy: { id: string; username: string } | null
  receiptItems: PurchaseReceiptItem[]
}

/** GET /api/purchases/:id adds the receipts, newest first. */
export interface PurchaseDetails extends Purchase {
  receipts: PurchaseReceipt[]
}

export const PURCHASE_SORT_FIELDS = ['purchaseDate', 'referenceNumber', 'totalAmount', 'status', 'createdAt'] as const
export type PurchaseSortField = (typeof PURCHASE_SORT_FIELDS)[number]

export interface PurchaseListParams {
  search: string
  vendorId: string
  status: PurchaseStatus | ''
  dateFrom: string
  dateTo: string
  sortBy: PurchaseSortField
  sortOrder: 'asc' | 'desc'
  page: number
  pageSize: number
}

/** One line of a create or update request: exactly one of assetCategoryId and stockItemId. */
export interface PurchaseItemRequest {
  description: string
  assetCategoryId?: string
  stockItemId?: string
  quantity: number
  unitCost: number
}

export interface CreatePurchaseRequest {
  referenceNumber: string
  vendorId: string
  /** YYYY-MM-DD */
  purchaseDate: string
  documentReference?: string
  notes?: string
  items: PurchaseItemRequest[]
}

/**
 * PATCH /api/purchases/:id. While DRAFT every field may change and `items`
 * replaces all lines. Once CONFIRMED only documentReference and notes may.
 * RECEIVED and CANCELLED purchases cannot be updated.
 */
export interface UpdatePurchaseRequest {
  referenceNumber?: string
  vendorId?: string
  purchaseDate?: string
  documentReference?: string | null
  notes?: string | null
  items?: PurchaseItemRequest[]
}

export interface ReceivePurchaseLineRequest {
  purchaseItemId: string
  quantityReceived: number
  /** Asset lines only: serial numbers of the units, in order. Optional. */
  serialNumbers?: string[]
}

export interface ReceivePurchaseRequest {
  lines: ReceivePurchaseLineRequest[]
  documentReference?: string
  notes?: string
}

/** POST /api/purchases/:id/receive returns the new receipt and whether the order is now fully received. */
export interface ReceivePurchaseResult {
  receiptId: string
  receivedAt: string
  fullyReceived: boolean
}

/** An item of GET /api/vendors (server/src/services/vendorService.ts). */
export interface Vendor {
  id: string
  name: string
  contactName: string | null
  email: string | null
  phone: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateVendorRequest {
  name: string
  contactName?: string
  email?: string
  phone?: string
  address?: string
}
