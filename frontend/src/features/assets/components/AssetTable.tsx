import { useMemo, type ReactNode } from 'react'
import { Archive, Eye, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatManufacturerAndModel } from '../formatting/assetValueFormatting'
import { getAvailableAssetActions, type AssetActionKind } from '../hooks/useAssetActionPermissions'
import type { Asset } from '../types/asset.types'
import { AssetHolderSummary } from './AssetHolderSummary'
import { AssetConditionBadge, AssetStatusBadge } from './AssetStatusBadge'
import { AssetTagValue } from './AssetTagValue'

interface AssetTableProps {
  query: PaginatedListQuery<Asset>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  /** Actions the user holds the permission for; each row also checks the asset's status. */
  permittedActions: Record<AssetActionKind, boolean>
  onAction: (kind: AssetActionKind, asset: Asset) => void
}

const none = <span className="text-muted-foreground">—</span>

export function AssetTable({ query, toolbar, emptyState, onPageChange, permittedActions, onAction }: AssetTableProps) {
  const columns = useMemo<DataTableColumn<Asset>[]>(
    () => [
      {
        id: 'asset',
        header: 'Asset',
        cell: (asset) => {
          const equipment = formatManufacturerAndModel(asset)
          return (
            <div className="min-w-0 max-w-72">
              <Link
                to={RECORD_PATHS.asset(asset.id)}
                className="font-medium text-foreground hover:text-primary hover:underline"
              >
                <AssetTagValue assetTag={asset.assetTag} />
              </Link>
              <p className="truncate text-sm">{asset.name}</p>
              {equipment ? <p className="truncate text-xs text-muted-foreground">{equipment}</p> : null}
            </div>
          )
        },
      },
      {
        id: 'category',
        header: 'Category',
        className: 'hidden md:table-cell',
        cell: (asset) => asset.category.name,
      },
      {
        id: 'serialNumber',
        header: 'Serial number',
        className: 'hidden lg:table-cell',
        cell: (asset) =>
          asset.serialNumber ? <span className="font-mono text-xs break-all">{asset.serialNumber}</span> : none,
      },
      {
        id: 'holder',
        header: 'Held by / location',
        className: 'hidden xl:table-cell',
        cell: (asset) => <AssetHolderSummary asset={asset} />,
      },
      {
        id: 'condition',
        header: 'Condition',
        className: 'hidden lg:table-cell',
        cell: (asset) => <AssetConditionBadge condition={asset.condition} />,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (asset) => <AssetStatusBadge status={asset.status} />,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (asset) => {
          const available = getAvailableAssetActions(permittedActions, asset.status)
          const actions: RowAction[] = [
            { id: 'view', label: 'View details', icon: Eye, to: RECORD_PATHS.asset(asset.id) },
          ]
          if (available.edit) {
            actions.push({ id: 'edit', label: 'Edit details', icon: Pencil, onSelect: () => onAction('edit', asset) })
          }
          if (available.retire) {
            actions.push({ id: 'retire', label: 'Retire', icon: Archive, onSelect: () => onAction('retire', asset) })
          }
          if (available.dispose) {
            actions.push({
              id: 'dispose',
              label: 'Dispose',
              icon: Trash2,
              destructive: true,
              onSelect: () => onAction('dispose', asset),
            })
          }
          return <RowActionsMenu label={`Actions for ${asset.assetTag}`} actions={actions} />
        },
      },
    ],
    [permittedActions, onAction],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(asset) => asset.id}
      caption="Assets"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
