import { useCallback, useState } from 'react'
import { Monitor, Plus } from 'lucide-react'
import { useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { DepartmentFilterCombobox, LocationFilterCombobox } from '@/features/organisation-lookups'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState } from '@/hooks/useListSortState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { AssetActionDialogs, type AssetActionState } from '../components/AssetActionDialogs'
import { AssetCategoryFilterCombobox } from '../components/AssetCategoryCombobox'
import { AssetFormDialog } from '../components/AssetFormDialog'
import { AssetSortSelect } from '../components/AssetSortSelect'
import { DEFAULT_ASSET_SORT } from '../formatting/assetSortOptions'
import { AssetStatusFilter } from '../components/AssetStatusFilter'
import { AssetTable } from '../components/AssetTable'
import { useAssetActionPermissions, type AssetActionKind } from '../hooks/useAssetActionPermissions'
import { useAssetList } from '../hooks/useAssetList'
import { ASSET_SORT_FIELDS, isAssetStatus, type Asset } from '../types/asset.types'

/** Filters accepted by GET /api/assets besides search and sorting. */
const ASSET_FILTER_KEYS = ['status', 'categoryId', 'departmentId', 'locationId'] as const

/** /assets: the asset register, with search, filters, sorting and the asset actions. */
export function AssetListPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  // Registration needs a category, which is chosen from the asset categories.
  const canRegister = can(PERMISSIONS.assetsRegister) && can(PERMISSIONS.assetCategoriesView)
  const permittedActions = useAssetActionPermissions()
  const listState = useListQueryState(ASSET_FILTER_KEYS)
  const sortState = useListSortState(listState.setListParams, ASSET_SORT_FIELDS, DEFAULT_ASSET_SORT)
  // A status in the URL that the backend does not know would be rejected (400): treat it as "all".
  const status = isAssetStatus(listState.filters.status) ? listState.filters.status : ''
  const query = useAssetList({
    search: listState.search,
    status,
    categoryId: listState.filters.categoryId,
    departmentId: listState.filters.departmentId,
    locationId: listState.filters.locationId,
    sortBy: sortState.sortBy,
    sortOrder: sortState.sortOrder,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [isRegistering, setIsRegistering] = useState(false)
  const [action, setAction] = useState<AssetActionState>(null)
  const openAction = useCallback((kind: AssetActionKind, asset: Asset) => setAction({ kind, asset }), [])

  const registerButton = canRegister ? (
    <Button onClick={() => setIsRegistering(true)}>
      <Plus aria-hidden />
      Register asset
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No assets match"
      description="No asset matches the current search and filters. Search looks at asset tags, names, serial numbers, manufacturers and models."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear search and filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Monitor}
      title="No assets yet"
      description={canRegister ? 'Register laptops, desktops, monitors and other equipment to track them here.' : undefined}
      action={registerButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Assets"
        description="The register of individually tracked equipment. Find assets by tag, name, serial number, manufacturer or model."
        actions={registerButton}
      />
      <AssetTable
        query={query}
        toolbar={
          <>
            <TableSearchInput value={listState.search} onSearchChange={listState.setSearch} label="Search assets" />
            <AssetStatusFilter
              value={status}
              onChange={(next) => listState.setFilter('status', next)}
              className="sm:w-44"
            />
            {can(PERMISSIONS.assetCategoriesView) ? (
              <AssetCategoryFilterCombobox
                value={listState.filters.categoryId}
                onChange={(categoryId) => listState.setFilter('categoryId', categoryId)}
                className="sm:w-48"
              />
            ) : null}
            {can(PERMISSIONS.departmentsView) ? (
              <DepartmentFilterCombobox
                value={listState.filters.departmentId}
                onChange={(departmentId) => listState.setFilter('departmentId', departmentId)}
                className="sm:w-52"
              />
            ) : null}
            {can(PERMISSIONS.locationsView) ? (
              <LocationFilterCombobox
                value={listState.filters.locationId}
                onChange={(locationId) => listState.setFilter('locationId', locationId)}
                className="sm:w-52"
              />
            ) : null}
            <AssetSortSelect
              value={{ sortBy: sortState.sortBy, sortOrder: sortState.sortOrder }}
              onChange={sortState.setSort}
              className="sm:w-56"
            />
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        permittedActions={permittedActions}
        onAction={openAction}
      />
      <AssetFormDialog
        open={isRegistering}
        onOpenChange={setIsRegistering}
        onSaved={(saved) => void navigate(RECORD_PATHS.asset(saved.id))}
      />
      <AssetActionDialogs action={action} onClose={() => setAction(null)} />
    </PageContainer>
  )
}
