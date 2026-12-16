import { PackageOpen } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { ROUTE_PATHS, RECORD_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import type { PurchasePermissions } from '../hooks/usePurchasePermissions'
import type { PurchaseDetails } from '../types/purchase.types'

/**
 * The purchase's receipts, newest first. Each lists what was received per
 * line. Asset lines registered one asset per unit; the backend does not
 * return which assets, so a search of the asset register is linked instead.
 */
export function PurchaseReceiptsList({ purchase, permissions }: { purchase: PurchaseDetails; permissions: PurchasePermissions }) {
  if (purchase.receipts.length === 0) {
    return (
      <EmptyState
        icon={PackageOpen}
        title="Nothing received yet"
        description={
          purchase.status === 'CONFIRMED'
            ? 'Each delivery is recorded as a receipt. Partial deliveries are fine.'
            : purchase.status === 'DRAFT'
              ? 'Items can be received once the purchase is confirmed.'
              : undefined
        }
      />
    )
  }
  const itemsById = new Map(purchase.purchaseItems.map((item) => [item.id, item]))
  return (
    <ol className="space-y-4">
      {purchase.receipts.map((receipt) => (
        <li key={receipt.id} className="rounded-lg border p-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <p className="text-sm font-medium">{formatDateTime(receipt.receivedAt)}</p>
            <p className="text-xs text-muted-foreground">
              {receipt.receivedBy ? `Received by ${receipt.receivedBy.username}` : 'Receiver not recorded'}
              {receipt.documentReference ? ` · ${receipt.documentReference}` : ''}
            </p>
          </div>
          <ul className="mt-3 divide-y text-sm">
            {receipt.receiptItems.map((receiptItem) => {
              const line = itemsById.get(receiptItem.purchaseItemId)
              const isAsset = receiptItem.purchaseItem.assetCategoryId !== null
              const unit = line?.stockItem?.unit
              return (
                <li key={receiptItem.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="min-w-0">
                    <span className="font-medium tabular-nums">{formatCount(receiptItem.quantityReceived)}</span>
                    {unit ? ` ${unit}` : ''} × {receiptItem.purchaseItem.description}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {isAsset ? (
                      <>
                        {formatCount(receiptItem.quantityReceived)} {receiptItem.quantityReceived === 1 ? 'asset' : 'assets'} registered
                        {permissions.viewAssets ? (
                          <>
                            {' · '}
                            <Link
                              to={buildFilteredListPath(ROUTE_PATHS.assets, {
                                search: receiptItem.purchaseItem.description,
                                categoryId: receiptItem.purchaseItem.assetCategoryId ?? '',
                              })}
                              className="text-primary hover:underline"
                            >
                              Search the asset register
                            </Link>
                          </>
                        ) : null}
                      </>
                    ) : (
                      <>
                        Added to stock
                        {permissions.viewStock && receiptItem.purchaseItem.stockItemId ? (
                          <>
                            {' · '}
                            <Link
                              to={RECORD_PATHS.stockItem(receiptItem.purchaseItem.stockItemId)}
                              className="text-primary hover:underline"
                            >
                              View stock item
                            </Link>
                          </>
                        ) : null}
                      </>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          {receipt.notes ? <p className="mt-2 text-sm whitespace-pre-line text-muted-foreground">{receipt.notes}</p> : null}
        </li>
      ))}
    </ol>
  )
}
