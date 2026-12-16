import { Plus, ShoppingCart } from 'lucide-react'
import { Link } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS } from '@/config/routePaths'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState, type ListSort } from '@/hooks/useListSortState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { PurchaseDateRangeFilter, PurchaseSortSelect, PurchaseStatusFilter } from '../components/PurchaseListFilters'
import { PurchaseTable } from '../components/PurchaseTable'
import { VendorFilterCombobox } from '../components/VendorComboboxes'
import { usePurchasePermissions } from '../hooks/usePurchasePermissions'
import { usePurchaseList } from '../hooks/usePurchaseQueries'
import { PURCHASE_SORT_FIELDS, PURCHASE_STATUSES, type PurchaseSortField, type PurchaseStatus } from '../types/purchase.types'

/** Filters accepted by GET /api/purchases. */
const PURCHASE_FILTER_KEYS = ['status', 'vendorId', 'dateFrom', 'dateTo'] as const
const DEFAULT_PURCHASE_SORT: ListSort<PurchaseSortField> = { sortBy: 'purchaseDate', sortOrder: 'desc' }

function toStatus(value: string): PurchaseStatus | '' {
  return (PURCHASE_STATUSES as readonly string[]).includes(value) ? (value as PurchaseStatus) : ''
}

function toDateFilter(value: string): string {
  return isRealCalendarDate(value) ? value : ''
}

/** /purchasing: the purchase order register. */
export function PurchaseListPage() {
  const permissions = usePurchasePermissions()
  const listState = useListQueryState(PURCHASE_FILTER_KEYS)
  const sortState = useListSortState(listState.setListParams, PURCHASE_SORT_FIELDS, DEFAULT_PURCHASE_SORT)
  const status = toStatus(listState.filters.status)
  const dateFrom = toDateFilter(listState.filters.dateFrom)
  const dateTo = toDateFilter(listState.filters.dateTo)
  const query = usePurchaseList({
    search: listState.search,
    vendorId: permissions.viewVendors ? listState.filters.vendorId : '',
    status,
    dateFrom,
    dateTo,
    sortBy: sortState.sortBy,
    sortOrder: sortState.sortOrder,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })

  const createButton = permissions.create ? (
    <Button asChild>
      <Link to={MODULE_PAGE_PATHS.newPurchase}>
        <Plus aria-hidden />
        New purchase
      </Link>
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No purchases match"
      description="No purchase matches the current search or filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={ShoppingCart}
      title="No purchases yet"
      description={permissions.create ? 'Record a purchase order, confirm it with the vendor, then receive the items.' : undefined}
      action={createButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Purchasing"
        description="Purchase orders from draft to receipt. Receiving registers assets and adds stock."
        actions={createButton}
      />
      <PurchaseTable
        query={query}
        permissions={permissions}
        emptyState={emptyState}
        onPageChange={listState.setPage}
        toolbar={
          <>
            <TableSearchInput
              value={listState.search}
              onSearchChange={listState.setSearch}
              label="Search reference or notes"
            />
            <PurchaseStatusFilter
              value={status}
              onChange={(next) => listState.setFilter('status', next)}
              className="sm:w-40"
            />
            {permissions.viewVendors ? (
              <VendorFilterCombobox
                value={listState.filters.vendorId}
                onChange={(vendorId) => listState.setFilter('vendorId', vendorId)}
                className="sm:w-52"
              />
            ) : null}
            <PurchaseDateRangeFilter
              from={dateFrom}
              to={dateTo}
              onChange={(key, value) => {
                if (value === '' || isRealCalendarDate(value)) listState.setFilter(key, value)
              }}
            />
            <PurchaseSortSelect
              sortBy={sortState.sortBy}
              sortOrder={sortState.sortOrder}
              onChange={sortState.setSort}
              className="sm:w-56"
            />
          </>
        }
      />
    </PageContainer>
  )
}
