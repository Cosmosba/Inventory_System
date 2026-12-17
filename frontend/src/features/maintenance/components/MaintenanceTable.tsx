import { useMemo, type ReactNode } from 'react'
import { CheckCircle2, Eye, Monitor, Pencil, Play, XCircle } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetTagValue } from '@/features/assets'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import { formatRepairCost } from '../formatting/maintenancePresentation'
import type { MaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { getAvailableMaintenanceActions } from '../rules/maintenanceRules'
import type { MaintenanceRecord } from '../types/maintenance.types'
import type { MaintenanceActionKind } from './MaintenanceActionDialogs'
import { MaintenanceStatusBadge } from './MaintenanceStatusBadge'

interface MaintenanceTableProps {
  query: PaginatedListQuery<MaintenanceRecord>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  permissions: MaintenancePermissions
  onAction: (kind: MaintenanceActionKind, record: MaintenanceRecord) => void
}

const none = <span className="text-muted-foreground">—</span>

/** The maintenance register: one row per record, newest reported first by default. */
export function MaintenanceTable({ query, toolbar, emptyState, onPageChange, permissions, onAction }: MaintenanceTableProps) {
  const columns = useMemo<DataTableColumn<MaintenanceRecord>[]>(
    () => [
      {
        id: 'asset',
        header: 'Asset',
        cell: (record) => (
          <div className="min-w-0 max-w-56">
            <Link
              to={RECORD_PATHS.maintenance(record.id)}
              aria-label={`${record.asset.assetTag} maintenance reported ${formatCalendarDate(record.reportedDate)}`}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              <AssetTagValue assetTag={record.asset.assetTag} />
            </Link>
            <p className="truncate text-sm">{record.asset.name}</p>
            <p className="truncate text-xs text-muted-foreground">{record.asset.category.name}</p>
          </div>
        ),
      },
      {
        id: 'problem',
        header: 'Problem',
        className: 'hidden md:table-cell',
        cell: (record) => <p className="line-clamp-2 max-w-72 text-sm">{record.problemDescription}</p>,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (record) => (
          <div className="flex flex-col items-start gap-1">
            <MaintenanceStatusBadge status={record.status} />
            <span className="text-xs whitespace-nowrap text-muted-foreground sm:hidden">
              Reported {formatCalendarDate(record.reportedDate)}
            </span>
          </div>
        ),
      },
      {
        id: 'reported',
        header: 'Reported',
        className: 'hidden sm:table-cell',
        cell: (record) => (
          <div className="whitespace-nowrap">
            <p>{formatCalendarDate(record.reportedDate)}</p>
            {record.createdBy ? <p className="text-xs text-muted-foreground">by {record.createdBy.username}</p> : null}
          </div>
        ),
      },
      {
        id: 'progress',
        header: 'Started / resolved',
        className: 'hidden lg:table-cell',
        cell: (record) =>
          record.startedDate || record.resolvedDate ? (
            <div className="text-sm whitespace-nowrap">
              {record.startedDate ? <p>Started {formatCalendarDate(record.startedDate)}</p> : null}
              {record.resolvedDate ? <p>Resolved {formatCalendarDate(record.resolvedDate)}</p> : null}
            </div>
          ) : (
            none
          ),
      },
      {
        id: 'technician',
        header: 'Technician',
        className: 'hidden xl:table-cell',
        cell: (record) =>
          record.technician || record.assignedTo ? (
            <div className="max-w-44 text-sm">
              {record.technician ? <p className="truncate">{record.technician}</p> : null}
              {record.assignedTo ? (
                <p className="truncate text-xs text-muted-foreground">Assigned to {record.assignedTo.username}</p>
              ) : null}
            </div>
          ) : (
            none
          ),
      },
      {
        id: 'cost',
        header: <span className="block text-right">Repair cost</span>,
        className: 'hidden text-right lg:table-cell',
        cell: (record) => {
          const cost = formatRepairCost(record.repairCost)
          return cost ? <span className="tabular-nums">{cost}</span> : none
        },
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (record) => {
          const available = getAvailableMaintenanceActions(permissions, record)
          const actions: RowAction[] = [
            { id: 'view', label: 'View record', icon: Eye, to: RECORD_PATHS.maintenance(record.id) },
          ]
          if (permissions.viewAssets) {
            actions.push({ id: 'asset', label: 'View asset', icon: Monitor, to: RECORD_PATHS.asset(record.asset.id) })
          }
          if (available.start) actions.push({ id: 'start', label: 'Start work', icon: Play, onSelect: () => onAction('start', record) })
          if (available.edit) actions.push({ id: 'edit', label: 'Edit details', icon: Pencil, onSelect: () => onAction('edit', record) })
          if (available.resolve) {
            actions.push({ id: 'resolve', label: 'Resolve', icon: CheckCircle2, onSelect: () => onAction('resolve', record) })
          }
          if (available.cancel) {
            actions.push({
              id: 'cancel',
              label: 'Cancel record',
              icon: XCircle,
              destructive: true,
              onSelect: () => onAction('cancel', record),
            })
          }
          return <RowActionsMenu label={`Actions for the ${record.asset.assetTag} maintenance reported ${formatCalendarDate(record.reportedDate)}`} actions={actions} />
        },
      },
    ],
    [permissions, onAction],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(record) => record.id}
      caption="Maintenance records"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
