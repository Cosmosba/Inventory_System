import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import type { PurchasePermissions } from '../hooks/usePurchasePermissions'
import { getLineKind, getOutstandingQuantity } from '../rules/purchaseRules'
import type { Purchase, PurchaseItem } from '../types/purchase.types'

function LineTarget({ item, permissions }: { item: PurchaseItem; permissions: PurchasePermissions }) {
  if (getLineKind(item) === 'asset') {
    const category = item.assetCategory
    return (
      <span className="text-xs text-muted-foreground">
        Assets · {category?.name ?? 'Unknown category'}
        {category && !category.tagPrefix ? (
          <span className="mt-0.5 flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <TriangleAlert className="size-3" aria-hidden />
            The category has no tag prefix; receiving is rejected until one is set.
          </span>
        ) : null}
        {category && !category.isSerialized ? (
          <span className="mt-0.5 flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <TriangleAlert className="size-3" aria-hidden />
            The category is not serialized; the backend rejects receiving assets into it.
          </span>
        ) : null}
      </span>
    )
  }
  const stockItem = item.stockItem
  if (!stockItem) return <span className="text-xs text-muted-foreground">Stock</span>
  return (
    <span className="text-xs text-muted-foreground">
      Stock ·{' '}
      {permissions.viewStock ? (
        <Link to={RECORD_PATHS.stockItem(stockItem.id)} className="text-primary hover:underline">
          {stockItem.name}
        </Link>
      ) : (
        stockItem.name
      )}{' '}
      <span className="font-mono">({stockItem.sku})</span>
    </span>
  )
}

/** The purchase's lines with quantities ordered, received and outstanding. */
export function PurchaseItemsTable({ purchase, permissions }: { purchase: Purchase; permissions: PurchasePermissions }) {
  const showReceiving = purchase.status === 'CONFIRMED' || purchase.status === 'RECEIVED'
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableCaption className="sr-only">Purchase lines</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Line</TableHead>
            <TableHead className="text-right">Ordered</TableHead>
            {showReceiving ? <TableHead className="text-right">Received</TableHead> : null}
            {showReceiving ? <TableHead className="text-right">Outstanding</TableHead> : null}
            <TableHead className="hidden text-right sm:table-cell">Unit cost</TableHead>
            <TableHead className="text-right">Line total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchase.purchaseItems.map((item) => {
            const outstanding = getOutstandingQuantity(item)
            const unit = item.stockItem?.unit
            return (
              <TableRow key={item.id}>
                <TableCell className="max-w-80 whitespace-normal">
                  <p className="font-medium">{item.description}</p>
                  <LineTarget item={item} permissions={permissions} />
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCount(item.quantity)}
                  {unit ? <span className="text-muted-foreground"> {unit}</span> : null}
                </TableCell>
                {showReceiving ? <TableCell className="text-right tabular-nums">{formatCount(item.quantityReceived)}</TableCell> : null}
                {showReceiving ? (
                  <TableCell className="text-right tabular-nums">
                    {outstanding > 0 ? (
                      <span className="font-medium text-amber-700 dark:text-amber-400">{formatCount(outstanding)}</span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </TableCell>
                ) : null}
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatAmount(item.unitCost)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatAmount(item.totalCost)}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={showReceiving ? 4 : 2} className="text-right">
              Total
            </TableCell>
            <TableCell className="hidden sm:table-cell" />
            <TableCell className="text-right font-semibold tabular-nums">{formatAmount(purchase.totalAmount)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
