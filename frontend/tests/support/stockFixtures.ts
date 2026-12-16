import type { StockItem, StockItemDetails, StockMovement } from '@/features/stock/types/stock.types'

/** Stock records shaped like the /api/stock responses. Fixtures only: no real records. */

export const TONER: StockItem = {
  id: 'stock-toner',
  name: 'HP 26A toner',
  sku: 'TONER-HP-26A',
  categoryId: 'cat-consumables',
  unit: 'cartridge',
  currentQuantity: 12,
  minimumQuantity: 5,
  notes: 'Store room B',
  createdAt: '2026-01-05T09:00:00.000Z',
  updatedAt: '2026-03-01T09:00:00.000Z',
  category: { id: 'cat-consumables', name: 'Consumables', isSerialized: false },
}

export const PATCH_CABLES: StockItem = {
  ...TONER,
  id: 'stock-cables',
  name: 'Cat6 patch cable 2m',
  sku: 'CAB-CAT6-2M',
  unit: 'piece',
  currentQuantity: 3,
  minimumQuantity: 10,
  notes: null,
}

export const MICE: StockItem = {
  ...TONER,
  id: 'stock-mice',
  name: 'USB mouse',
  sku: 'MOUSE-USB',
  categoryId: null,
  category: null,
  unit: 'piece',
  currentQuantity: 0,
  minimumQuantity: 0,
  notes: null,
}

export const TONER_DETAILS: StockItemDetails = { ...TONER, _count: { stockMovements: 2 } }

export const TONER_ISSUE: StockMovement = {
  id: 'mov-issue-1',
  stockItemId: TONER.id,
  movementType: 'ISSUE',
  quantity: -2,
  quantityBefore: 14,
  quantityAfter: 12,
  purchaseItemId: null,
  issuedToEmployeeId: 'emp-1',
  issuedToDepartmentId: 'dept-it',
  reference: 'REQ-881',
  notes: null,
  performedByUserId: 'user-1',
  createdAt: '2026-03-01T10:00:00.000Z',
  stockItem: { id: TONER.id, name: TONER.name, sku: TONER.sku, unit: TONER.unit },
  issuedToEmployee: { id: 'emp-1', firstName: 'Ama', lastName: 'Mensah', employeeNumber: 'GH-0042' },
  issuedToDepartment: { id: 'dept-it', name: 'Information Technology', code: 'IT' },
  performedBy: { id: 'user-1', username: 'it.officer' },
}

export const TONER_PURCHASE: StockMovement = {
  ...TONER_ISSUE,
  id: 'mov-purchase-1',
  movementType: 'PURCHASE',
  quantity: 10,
  quantityBefore: 4,
  quantityAfter: 14,
  purchaseItemId: 'pi-toner',
  issuedToEmployeeId: null,
  issuedToDepartmentId: null,
  reference: null,
  notes: null,
  createdAt: '2026-02-20T10:00:00.000Z',
  issuedToEmployee: null,
  issuedToDepartment: null,
}

/** The movement the backend returns for an action on TONER. */
export function tonerMovement(overrides: Partial<StockMovement>): StockMovement {
  return { ...TONER_ISSUE, id: 'mov-new', issuedToEmployee: null, issuedToDepartment: null, ...overrides }
}
