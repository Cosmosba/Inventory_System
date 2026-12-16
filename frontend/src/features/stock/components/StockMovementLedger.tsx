import { History } from 'lucide-react'
import { EmptyState } from '@/components/feedback/EmptyState'
import { Button } from '@/components/ui/button'
import { EmployeeFilterCombobox } from '@/features/organisation-lookups'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState, type ListSort } from '@/hooks/useListSortState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { useStockPermissions } from '../hooks/useStockPermissions'
import { useStockMovementList } from '../hooks/useStockQueries'
import { STOCK_MOVEMENT_TYPES, type StockMovementType } from '../types/stock.types'
import {
  StockMovementDateRangeFilter,
  StockMovementSortSelect,
  StockMovementTypeFilter,
} from './StockListFilters'
import { StockItemFilterCombobox } from './StockLookupComboboxes'
import { StockMovementTable } from './StockMovementTable'

/** Filters accepted by GET /api/stock/movements (the department filter is not offered here). */
const MOVEMENT_FILTER_KEYS = ['stockItemId', 'movementType', 'issuedToEmployeeId', 'dateFrom', 'dateTo'] as const
const MOVEMENT_SORT_FIELDS = ['createdAt'] as const
const DEFAULT_MOVEMENT_SORT: ListSort<'createdAt'> = { sortBy: 'createdAt', sortOrder: 'desc' }

function toMovementType(value: string): StockMovementType | '' {
  return (STOCK_MOVEMENT_TYPES as readonly string[]).includes(value) ? (value as StockMovementType) : ''
}

function toDateFilter(value: string): string {
  return isRealCalendarDate(value) ? value : ''
}

interface StockMovementLedgerProps {
  /** Limits the ledger to one item (its details page); otherwise all items, with an item filter. */
  stockItemId?: string
}

/** The movement ledger with its filters, kept in the URL. */
export function StockMovementLedger({ stockItemId }: StockMovementLedgerProps) {
  const permissions = useStockPermissions()
  const listState = useListQueryState(MOVEMENT_FILTER_KEYS)
  const sortState = useListSortState(listState.setListParams, MOVEMENT_SORT_FIELDS, DEFAULT_MOVEMENT_SORT)
  const movementType = toMovementType(listState.filters.movementType)
  const dateFrom = toDateFilter(listState.filters.dateFrom)
  const dateTo = toDateFilter(listState.filters.dateTo)
  const query = useStockMovementList({
    stockItemId: stockItemId ?? listState.filters.stockItemId,
    movementType,
    issuedToEmployeeId: permissions.viewEmployees ? listState.filters.issuedToEmployeeId : '',
    dateFrom,
    dateTo,
    sortOrder: sortState.sortOrder,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No movements match"
      description="No movement matches the current filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={History}
      title="No movements yet"
      description={
        stockItemId
          ? 'Receipts, issues, returns, adjustments and disposals of this item will be listed here.'
          : 'Every change of a stock balance is recorded here.'
      }
    />
  )

  return (
    <StockMovementTable
      query={query}
      showItem={!stockItemId}
      emptyState={emptyState}
      onPageChange={listState.setPage}
      toolbar={
        <>
          {!stockItemId ? (
            <StockItemFilterCombobox
              value={listState.filters.stockItemId}
              onChange={(id) => listState.setFilter('stockItemId', id)}
              className="sm:w-56"
            />
          ) : null}
          <StockMovementTypeFilter
            value={movementType}
            onChange={(type) => listState.setFilter('movementType', type)}
            className="sm:w-48"
          />
          {permissions.viewEmployees ? (
            <EmployeeFilterCombobox
              value={listState.filters.issuedToEmployeeId}
              onChange={(employeeId) => listState.setFilter('issuedToEmployeeId', employeeId)}
              className="sm:w-56"
            />
          ) : null}
          <StockMovementDateRangeFilter
            from={dateFrom}
            to={dateTo}
            onChange={(key, value) => {
              if (value === '' || isRealCalendarDate(value)) listState.setFilter(key, value)
            }}
          />
          <StockMovementSortSelect
            value={sortState.sortOrder}
            onChange={(sortOrder) => sortState.setSort({ sortBy: 'createdAt', sortOrder })}
            className="sm:w-40"
          />
        </>
      }
    />
  )
}
