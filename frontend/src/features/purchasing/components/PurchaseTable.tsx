import { useMemo, type ReactNode } from 'react'
import { Eye, PackageCheck, Pencil } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import type { PurchasePermissions } from '../hooks/usePurchasePermissions'
import { getAvailablePurchaseActions, getReceivingProgress } from '../rules/purchaseRules'
import type { Purchase } from '../types/purchase.types'
import { PurchaseStatusBadge, ReceivingProgressBar } from './PurchaseStatusBadge'

interface PurchaseTableProps {
  query: PaginatedListQuery<Purchase>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  permissions: PurchasePermissions
}

export function PurchaseTable({ query, toolbar, emptyState, onPageChange, permissions }: PurchaseTableProps) {
  const columns = useMemo<DataTableColumn<Purchase>[]>(
    () => [
      {
        id: 'reference',
        header: 'Reference',
        cell: (purchase) => (
          <div className="min-w-0 max-w-56">
            <Link
              to={RECORD_PATHS.purchase(purchase.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {purchase.referenceNumber}
            </Link>
            <p className="truncate text-xs text-muted-foreground">
              {formatCount(purchase.purchaseItems.length)} {purchase.purchaseItems.length === 1 ? 'line' : 'lines'}
              {purchase.documentReference ? ` · ${purchase.documentReference}` : ''}
            </p>
          </div>
        ),
      },
      {
        id: 'vendor',
        header: 'Vendor',
        cell: (purchase) => <span className="block max-w-48 truncate">{purchase.vendor.name}</span>,
      },
      {
        id: 'date',
        header: 'Purchase date',
        className: 'hidden md:table-cell',
        cell: (purchase) => <span className="whitespace-nowrap">{formatCalendarDate(purchase.purchaseDate)}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (purchase) => <PurchaseStatusBadge status={purchase.status} />,
      },
      {
        id: 'received',
        header: 'Received',
        className: 'hidden lg:table-cell',
        cell: (purchase) =>
          purchase.status === 'CANCELLED' || purchase.status === 'DRAFT' ? (
            <span className="text-xs text-muted-foreground">{purchase.status === 'DRAFT' ? 'Not yet ordered' : '—'}</span>
          ) : (
            <ReceivingProgressBar progress={getReceivingProgress(purchase.purchaseItems)} compact className="w-36" />
          ),
      },
      {
        id: 'total',
        header: <span className="block text-right">Total</span>,
        className: 'text-right',
        cell: (purchase) => <span className="font-medium whitespace-nowrap tabular-nums">{formatAmount(purchase.totalAmount)}</span>,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (purchase) => {
          const available = getAvailablePurchaseActions(purchase, permissions)
          const actions: RowAction[] = [
            { id: 'view', label: 'View purchase', icon: Eye, to: RECORD_PATHS.purchase(purchase.id) },
          ]
          if (available.receive) {
            actions.push({ id: 'receive', label: 'Receive items', icon: PackageCheck, to: RECORD_PATHS.purchaseReceive(purchase.id) })
          }
          if (available.edit) {
            actions.push({ id: 'edit', label: 'Edit purchase', icon: Pencil, to: RECORD_PATHS.purchaseEdit(purchase.id) })
          }
          return <RowActionsMenu label={`Actions for ${purchase.referenceNumber}`} actions={actions} />
        },
      },
    ],
    [permissions],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(purchase) => purchase.id}
      caption="Purchases"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
