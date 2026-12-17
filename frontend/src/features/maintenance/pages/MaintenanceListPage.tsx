import { useCallback, useState } from 'react'
import { Wrench } from 'lucide-react'
import { useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetFilterCombobox } from '@/features/assets'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState, type ListSort } from '@/hooks/useListSortState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { MaintenanceActionDialogs, type MaintenanceActionKind, type MaintenanceActionState } from '../components/MaintenanceActionDialogs'
import { MaintenanceSortSelect, MaintenanceStatusFilter } from '../components/MaintenanceListFilters'
import { MaintenanceTable } from '../components/MaintenanceTable'
import { ReportMaintenanceDialog } from '../components/ReportMaintenanceDialog'
import { useMaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { useMaintenanceList } from '../hooks/useMaintenanceQueries'
import {
  MAINTENANCE_SORT_FIELDS,
  MAINTENANCE_STATUSES,
  type MaintenanceRecord,
  type MaintenanceSortField,
  type MaintenanceStatus,
} from '../types/maintenance.types'

/** Filters accepted by GET /api/maintenance (besides `search`). */
const MAINTENANCE_FILTER_KEYS = ['status', 'assetId'] as const
const DEFAULT_MAINTENANCE_SORT: ListSort<MaintenanceSortField> = { sortBy: 'reportedDate', sortOrder: 'desc' }

function toStatus(value: string): MaintenanceStatus | '' {
  return (MAINTENANCE_STATUSES as readonly string[]).includes(value) ? (value as MaintenanceStatus) : ''
}

/** /maintenance: the maintenance register. */
export function MaintenanceListPage() {
  const navigate = useNavigate()
  const permissions = useMaintenancePermissions()
  const listState = useListQueryState(MAINTENANCE_FILTER_KEYS)
  const sortState = useListSortState(listState.setListParams, MAINTENANCE_SORT_FIELDS, DEFAULT_MAINTENANCE_SORT)
  const status = toStatus(listState.filters.status)
  const query = useMaintenanceList({
    search: listState.search,
    status,
    assetId: listState.filters.assetId,
    sortBy: sortState.sortBy,
    sortOrder: sortState.sortOrder,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [isReporting, setIsReporting] = useState(false)
  const [action, setAction] = useState<MaintenanceActionState>(null)
  const openAction = useCallback(
    (kind: MaintenanceActionKind, record: MaintenanceRecord) => setAction({ kind, record }),
    [],
  )

  const reportButton = permissions.reportAnyAsset ? (
    <Button onClick={() => setIsReporting(true)}>
      <Wrench aria-hidden />
      Report maintenance
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No maintenance records match"
      description="No record matches the current search or filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Wrench}
      title="No maintenance records yet"
      description={
        permissions.reportAnyAsset ? 'Report a problem with an available asset to take it out of service for repair.' : undefined
      }
      action={reportButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Maintenance"
        description="Problems reported with assets, the work done and its cost. An asset under maintenance cannot be assigned."
        actions={reportButton}
      />
      <MaintenanceTable
        query={query}
        permissions={permissions}
        emptyState={emptyState}
        onPageChange={listState.setPage}
        onAction={openAction}
        toolbar={
          <>
            <TableSearchInput
              value={listState.search}
              onSearchChange={listState.setSearch}
              label="Search asset, problem or technician"
            />
            <MaintenanceStatusFilter
              value={status}
              onChange={(next) => listState.setFilter('status', next)}
              className="sm:w-40"
            />
            {permissions.viewAssets ? (
              <AssetFilterCombobox
                value={listState.filters.assetId}
                onChange={(assetId) => listState.setFilter('assetId', assetId)}
                className="sm:w-56"
              />
            ) : null}
            <MaintenanceSortSelect
              sortBy={sortState.sortBy}
              sortOrder={sortState.sortOrder}
              onChange={sortState.setSort}
              className="sm:w-52"
            />
          </>
        }
      />
      {permissions.reportAnyAsset ? (
        <ReportMaintenanceDialog
          open={isReporting}
          onOpenChange={setIsReporting}
          onReported={(record) => void navigate(RECORD_PATHS.maintenance(record.id))}
        />
      ) : null}
      <MaintenanceActionDialogs action={action} onClose={() => setAction(null)} />
    </PageContainer>
  )
}
