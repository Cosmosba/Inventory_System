import type { StockItem, StockMovementKind, StockMovementType } from '../types/stock.types'

/**
 * Stock level of an item, following the backend's definitions
 * (server/src/services/stockService.ts and the dashboard report):
 * - out of stock: no units left;
 * - low stock: a minimum is set (> 0) and the balance is at or below it;
 * - otherwise in stock.
 * An item with no minimum is never "low"; it is out of stock only at 0.
 */
export type StockLevel = 'out' | 'low' | 'ok'

export function getStockLevel(item: Pick<StockItem, 'currentQuantity' | 'minimumQuantity'>): StockLevel {
  if (item.currentQuantity <= 0) return 'out'
  if (item.minimumQuantity > 0 && item.currentQuantity <= item.minimumQuantity) return 'low'
  return 'ok'
}

/** The ledger entry each movement operation creates. */
export const MOVEMENT_TYPE_OF_KIND: Record<StockMovementKind, StockMovementType> = {
  issue: 'ISSUE',
  return: 'RETURN',
  adjust: 'ADJUSTMENT',
  dispose: 'DISPOSAL',
}

/**
 * The signed change a movement makes to the balance. Issues and disposals
 * are entered as positive quantities and recorded as decreases; returns as
 * increases; an adjustment is entered as an increase or a decrease.
 */
export function getQuantityChange(kind: StockMovementKind, quantity: number, direction: 'increase' | 'decrease'): number {
  switch (kind) {
    case 'issue':
    case 'dispose':
      return -quantity
    case 'return':
      return quantity
    case 'adjust':
      return direction === 'increase' ? quantity : -quantity
  }
}

/** True when the movement would take the balance below zero, which the backend rejects. */
export function wouldGoBelowZero(currentQuantity: number, change: number): boolean {
  return currentQuantity + change < 0
}
