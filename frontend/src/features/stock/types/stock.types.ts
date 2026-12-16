/**
 * Stock records as returned by /api/stock (server/src/services/stockService.ts,
 * STOCK_ITEM_SELECT and MOVEMENT_SELECT).
 *
 * A stock item's `currentQuantity` is a cached balance maintained by the
 * backend from the movement ledger. It is never sent in a create or update
 * request: every change of quantity is a movement (purchase receipt, issue,
 * return, adjustment or disposal).
 */

export const STOCK_MOVEMENT_TYPES = ['PURCHASE', 'ISSUE', 'RETURN', 'ADJUSTMENT', 'DISPOSAL'] as const
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number]

export interface StockCategorySummary {
  id: string
  name: string
  isSerialized: boolean
}

export interface StockItem {
  id: string
  name: string
  /** Unique; stored upper-case. Cannot be changed after creation. */
  sku: string
  categoryId: string | null
  /** e.g. "piece", "box", "metre". */
  unit: string
  /** The current balance, maintained by the backend from the movements. */
  currentQuantity: number
  /** 0 means no minimum is set. */
  minimumQuantity: number
  notes: string | null
  createdAt: string
  updatedAt: string
  category: StockCategorySummary | null
}

/** GET /api/stock/:id adds the number of movements. */
export interface StockItemDetails extends StockItem {
  _count: { stockMovements: number }
}

export interface StockMovement {
  id: string
  stockItemId: string
  movementType: StockMovementType
  /** Signed: positive for purchases and returns, negative for issues and disposals; adjustments either way. */
  quantity: number
  quantityBefore: number
  quantityAfter: number
  /** Set for movements created by receiving a purchase. */
  purchaseItemId: string | null
  issuedToEmployeeId: string | null
  issuedToDepartmentId: string | null
  reference: string | null
  notes: string | null
  performedByUserId: string | null
  createdAt: string
  stockItem: { id: string; name: string; sku: string; unit: string }
  issuedToEmployee: { id: string; firstName: string; lastName: string; employeeNumber: string | null } | null
  issuedToDepartment: { id: string; name: string; code: string | null } | null
  performedBy: { id: string; username: string } | null
}

export interface StockItemListParams {
  search: string
  categoryId: string
  lowStock: boolean
  page: number
  pageSize: number
}

export interface StockMovementListParams {
  stockItemId: string
  movementType: StockMovementType | ''
  issuedToEmployeeId: string
  dateFrom: string
  dateTo: string
  sortOrder: 'asc' | 'desc'
  page: number
  pageSize: number
}

/** POST /api/stock. There is no quantity: new items start at 0. */
export interface CreateStockItemRequest {
  name: string
  sku: string
  categoryId?: string
  unit?: string
  minimumQuantity?: number
  notes?: string
}

/** PATCH /api/stock/:id. The SKU and the quantity are not accepted. */
export interface UpdateStockItemRequest {
  name?: string
  categoryId?: string | null
  unit?: string
  minimumQuantity?: number
  notes?: string | null
}

/** POST /api/stock/:id/issue and /return. */
export interface IssueOrReturnStockRequest {
  quantity: number
  issuedToEmployeeId?: string
  issuedToDepartmentId?: string
  reference?: string
  notes?: string
}

/** POST /api/stock/:id/adjust. The quantity is signed and not zero. */
export interface AdjustStockRequest {
  quantity: number
  reference?: string
  notes?: string
}

/** POST /api/stock/:id/dispose. The quantity is positive; the backend records it as a decrease. */
export interface DisposeStockRequest {
  quantity: number
  reference?: string
  notes?: string
}

export type StockMovementKind = 'issue' | 'return' | 'adjust' | 'dispose'
