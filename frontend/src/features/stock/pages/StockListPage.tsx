import { useCallback, useState } from 'react'
import { Boxes, History, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS, RECORD_PATHS } from '@/config/routePaths'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { StockActionDialogs, type StockActionState } from '../components/StockActionDialogs'
import { StockItemFormDialog } from '../components/StockItemFormDialog'
import { StockLevelFilter } from '../components/StockListFilters'
import { StockCategoryFilterCombobox } from '../components/StockLookupComboboxes'
import { StockItemTable } from '../components/StockItemTable'
import { useStockPermissions } from '../hooks/useStockPermissions'
import { useStockItemList } from '../hooks/useStockQueries'

/** Filters accepted by GET /api/stock. The backend orders items by name and offers no other sort. */
const STOCK_FILTER_KEYS = ['categoryId', 'lowStock'] as const

/** /stock: the stock register. */
export function StockListPage() {
  const navigate = useNavigate()
  const permissions = useStockPermissions()
  const listState = useListQueryState(STOCK_FILTER_KEYS)
  const lowStock = listState.filters.lowStock === 'true'
  const query = useStockItemList({
    search: listState.search,
    categoryId: permissions.viewCategories ? listState.filters.categoryId : '',
    lowStock,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [isCreating, setIsCreating] = useState(false)
  const [action, setAction] = useState<StockActionState>(null)
  const openAction = useCallback((next: NonNullable<StockActionState>) => setAction(next), [])

  const createButton = permissions.createItem ? (
    <Button onClick={() => setIsCreating(true)}>
      <Plus aria-hidden />
      New stock item
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No stock items match"
      description={lowStock ? 'No item matching the filters is at or below its minimum quantity.' : 'No stock item matches the current search or filters.'}
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Boxes}
      title="No stock items yet"
      description={permissions.createItem ? 'Add the consumables and spare parts you keep in stock.' : undefined}
      action={createButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Stock"
        description="Consumables and spare parts counted by quantity. Balances change only through recorded movements."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={MODULE_PAGE_PATHS.stockMovements}>
                <History aria-hidden />
                Movement history
              </Link>
            </Button>
            {createButton}
          </>
        }
      />
      <StockItemTable
        query={query}
        toolbar={
          <>
            <TableSearchInput value={listState.search} onSearchChange={listState.setSearch} label="Search by name or SKU" />
            {permissions.viewCategories ? (
              <StockCategoryFilterCombobox
                value={listState.filters.categoryId}
                onChange={(categoryId) => listState.setFilter('categoryId', categoryId)}
                className="sm:w-52"
              />
            ) : null}
            <StockLevelFilter
              lowStock={lowStock}
              onChange={(next) => listState.setFilter('lowStock', next ? 'true' : '')}
              className="sm:w-60"
            />
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        permissions={permissions}
        onAction={openAction}
      />
      {permissions.createItem && isCreating ? (
        <StockItemFormDialog
          open
          onOpenChange={setIsCreating}
          onSaved={(item) => void navigate(RECORD_PATHS.stockItem(item.id))}
        />
      ) : null}
      <StockActionDialogs action={action} onClose={() => setAction(null)} />
    </PageContainer>
  )
}
