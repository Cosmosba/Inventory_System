import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { cn } from '@/lib/utilities/classNames'
import { formatMovementCounterparty, formatQuantityChange } from '../formatting/stockPresentation'
import type { StockMovement } from '../types/stock.types'
import { StockMovementTypeBadge } from './StockBadges'

interface StockMovementTableProps {
  query: PaginatedListQuery<StockMovement>
  toolbar?: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  /** Shows the stock item of each movement (the ledger of all items); hidden on an item's own page. */
  showItem: boolean
}

const none = <span className="text-muted-foreground">—</span>

/**
 * The movement ledger: each row is one change of an item's balance with the
 * signed quantity and the balance before and after, as recorded by the
 * backend. Ledger entries cannot be edited or deleted.
 */
export function StockMovementTable({ query, toolbar, emptyState, onPageChange, showItem }: StockMovementTableProps) {
  const columns = useMemo<DataTableColumn<StockMovement>[]>(() => {
    const list: DataTableColumn<StockMovement>[] = [
      {
        id: 'date',
        header: 'Date',
        cell: (movement) => (
          <div className="whitespace-nowrap">
            <p>{formatDateTime(movement.createdAt)}</p>
            {movement.performedBy ? (
              <p className="text-xs text-muted-foreground">by {movement.performedBy.username}</p>
            ) : null}
          </div>
        ),
      },
    ]
    if (showItem) {
      list.push({
        id: 'item',
        header: 'Item',
        cell: (movement) => (
          <div className="min-w-0 max-w-60">
            <Link
              to={RECORD_PATHS.stockItem(movement.stockItem.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {movement.stockItem.name}
            </Link>
            <p className="truncate font-mono text-xs text-muted-foreground">{movement.stockItem.sku}</p>
          </div>
        ),
      })
    }
    list.push(
      {
        id: 'type',
        header: 'Movement',
        className: 'hidden sm:table-cell',
        cell: (movement) => <StockMovementTypeBadge type={movement.movementType} />,
      },
      {
        id: 'change',
        header: <span className="block text-right">Change</span>,
        className: 'text-right',
        cell: (movement) => (
          <div className="flex flex-col items-end gap-1">
            <span
              className={cn(
                'font-medium whitespace-nowrap tabular-nums',
              movement.quantity > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
              )}
            >
              {formatQuantityChange(movement.quantity)} <span className="font-normal text-muted-foreground">{movement.stockItem.unit}</span>
            </span>
            {/* On narrow screens the movement column is hidden; its badge sits under the change instead. */}
            <span className="sm:hidden">
              <StockMovementTypeBadge type={movement.movementType} />
            </span>
          </div>
        ),
      },
      {
        id: 'balance',
        header: <span className="block text-right">Balance</span>,
        className: 'hidden text-right sm:table-cell',
        cell: (movement) => (
          <span className="whitespace-nowrap tabular-nums">
            <span className="text-muted-foreground">{formatCount(movement.quantityBefore)} → </span>
            <span className="font-medium">{formatCount(movement.quantityAfter)}</span>
          </span>
        ),
      },
      {
        id: 'counterparty',
        header: 'Issued to / returned by',
        className: 'hidden lg:table-cell',
        cell: (movement) => {
          const counterparty = formatMovementCounterparty(movement)
          return counterparty ? <span className="block max-w-56 truncate">{counterparty}</span> : none
        },
      },
      {
        id: 'reference',
        header: 'Reference and notes',
        className: 'hidden md:table-cell',
        cell: (movement) =>
          movement.reference || movement.notes ? (
            <div className="max-w-64">
              {movement.reference ? <p className="truncate">{movement.reference}</p> : null}
              {movement.notes ? <p className="truncate text-xs text-muted-foreground">{movement.notes}</p> : null}
              {movement.movementType === 'PURCHASE' && !movement.reference ? (
                <p className="text-xs text-muted-foreground">From a purchase receipt</p>
              ) : null}
            </div>
          ) : movement.movementType === 'PURCHASE' ? (
            <span className="text-xs text-muted-foreground">From a purchase receipt</span>
          ) : (
            none
          ),
      },
    )
    return list
  }, [showItem])

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(movement) => movement.id}
      caption="Stock movements"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
