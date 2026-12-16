import { useMemo, type ReactNode } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Eye, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatCount } from '@/lib/formatting/numberFormatting'
import type { StockPermissions } from '../hooks/useStockPermissions'
import type { StockItem } from '../types/stock.types'
import type { StockActionState } from './StockActionDialogs'
import { StockLevelBadge } from './StockBadges'

interface StockItemTableProps {
  query: PaginatedListQuery<StockItem>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  permissions: StockPermissions
  onAction: (action: NonNullable<StockActionState>) => void
}

const none = <span className="text-muted-foreground">—</span>

export function StockItemTable({ query, toolbar, emptyState, onPageChange, permissions, onAction }: StockItemTableProps) {
  const columns = useMemo<DataTableColumn<StockItem>[]>(
    () => [
      {
        id: 'item',
        header: 'Item',
        cell: (item) => (
          <div className="min-w-0 max-w-72">
            <Link
              to={RECORD_PATHS.stockItem(item.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {item.name}
            </Link>
            <p className="truncate font-mono text-xs text-muted-foreground">{item.sku}</p>
          </div>
        ),
      },
      {
        id: 'category',
        header: 'Category',
        className: 'hidden md:table-cell',
        cell: (item) => (item.category ? item.category.name : none),
      },
      {
        id: 'quantity',
        header: <span className="block text-right">In stock</span>,
        className: 'text-right',
        cell: (item) => (
          <div className="flex flex-col items-end gap-1">
            <span className="whitespace-nowrap">
              <span className="font-medium tabular-nums">{formatCount(item.currentQuantity)}</span>{' '}
              <span className="text-muted-foreground">{item.unit}</span>
            </span>
            {/* On narrow screens the stock level column is hidden; its badge sits under the balance instead. */}
            <span className="sm:hidden">
              <StockLevelBadge item={item} />
            </span>
          </div>
        ),
      },
      {
        id: 'minimum',
        header: <span className="block text-right">Minimum</span>,
        className: 'hidden text-right sm:table-cell',
        cell: (item) =>
          item.minimumQuantity > 0 ? <span className="tabular-nums">{formatCount(item.minimumQuantity)}</span> : none,
      },
      {
        id: 'level',
        header: 'Stock level',
        className: 'hidden sm:table-cell',
        cell: (item) => <StockLevelBadge item={item} />,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (item) => {
          const actions: RowAction[] = [
            { id: 'view', label: 'View item and movements', icon: Eye, to: RECORD_PATHS.stockItem(item.id) },
          ]
          if (permissions.movement.issue && item.currentQuantity > 0) {
            actions.push({ id: 'issue', label: 'Issue stock', icon: ArrowUpFromLine, onSelect: () => onAction({ kind: 'issue', item }) })
          }
          if (permissions.movement.return) {
            actions.push({ id: 'return', label: 'Record return', icon: ArrowDownToLine, onSelect: () => onAction({ kind: 'return', item }) })
          }
          if (permissions.movement.adjust) {
            actions.push({ id: 'adjust', label: 'Adjust stock', icon: SlidersHorizontal, onSelect: () => onAction({ kind: 'adjust', item }) })
          }
          if (permissions.updateItem) {
            actions.push({ id: 'edit', label: 'Edit details', icon: Pencil, onSelect: () => onAction({ kind: 'edit', item }) })
          }
          if (permissions.movement.dispose && item.currentQuantity > 0) {
            actions.push({
              id: 'dispose',
              label: 'Dispose of stock',
              icon: Trash2,
              destructive: true,
              onSelect: () => onAction({ kind: 'dispose', item }),
            })
          }
          return <RowActionsMenu label={`Actions for ${item.name}`} actions={actions} />
        },
      },
    ],
    [permissions, onAction],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(item) => item.id}
      caption="Stock items"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
