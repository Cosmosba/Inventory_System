import type { PurchasePermissions } from '../hooks/usePurchasePermissions'
import type { Purchase, PurchaseItem, PurchaseStatus } from '../types/purchase.types'

/**
 * The purchase lifecycle as enforced by server/src/services/purchaseService.ts:
 * - DRAFT: everything may be edited (the lines are replaced as a whole);
 *   it can be confirmed or cancelled.
 * - CONFIRMED: only the document reference and notes may be edited; items
 *   can be received; it can be cancelled while nothing has been received.
 * - RECEIVED: set by the backend when every line is fully received. Final.
 * - CANCELLED: final.
 */

export type PurchaseLineKind = 'asset' | 'stock'

export function getLineKind(item: Pick<PurchaseItem, 'assetCategoryId'>): PurchaseLineKind {
  return item.assetCategoryId ? 'asset' : 'stock'
}

export function getOutstandingQuantity(item: Pick<PurchaseItem, 'quantity' | 'quantityReceived'>): number {
  return Math.max(0, item.quantity - item.quantityReceived)
}

export interface ReceivingProgress {
  ordered: number
  received: number
  outstanding: number
  /** Lines with something still to receive. */
  openLines: number
}

export function getReceivingProgress(items: readonly PurchaseItem[]): ReceivingProgress {
  let ordered = 0
  let received = 0
  let openLines = 0
  for (const item of items) {
    ordered += item.quantity
    received += item.quantityReceived
    if (getOutstandingQuantity(item) > 0) openLines += 1
  }
  return { ordered, received, outstanding: Math.max(0, ordered - received), openLines }
}

export function hasReceivedAnything(items: readonly PurchaseItem[]): boolean {
  return items.some((item) => item.quantityReceived > 0)
}

export type PurchaseAction = 'edit' | 'confirm' | 'cancel' | 'receive'

/** The actions the purchase's status allows and the user is permitted to take. */
export function getAvailablePurchaseActions(
  purchase: Pick<Purchase, 'status' | 'purchaseItems'>,
  permissions: PurchasePermissions,
): Record<PurchaseAction, boolean> {
  const status: PurchaseStatus = purchase.status
  const progress = getReceivingProgress(purchase.purchaseItems)
  return {
    edit: status === 'DRAFT' ? permissions.updateDraft : status === 'CONFIRMED' && permissions.update,
    confirm: status === 'DRAFT' && permissions.confirm,
    cancel:
      (status === 'DRAFT' || status === 'CONFIRMED') && !hasReceivedAnything(purchase.purchaseItems) && permissions.cancel,
    receive: status === 'CONFIRMED' && progress.outstanding > 0 && permissions.receive,
  }
}
