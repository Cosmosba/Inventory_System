import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { StockItemListParams, StockMovementListParams } from '../types/stock.types'

const STOCK = ORGANISATION_DEPENDENT_QUERY_ROOTS.stock

/**
 * Query keys of the stock data. Everything lives under one root, so a
 * movement refreshes the item, the register, the ledger and the pickers'
 * options (which show quantities) with a single invalidation.
 */
export const stockQueryKeys = {
  all: STOCK,
  list: (params: StockItemListParams) => [...STOCK, 'list', params] as const,
  details: (stockItemId: string) => [...STOCK, 'details', stockItemId] as const,
  movements: (params: StockMovementListParams) => [...STOCK, 'movements', params] as const,
  itemSearch: (search: string) => [...STOCK, 'lookup', 'search', search] as const,
  itemOption: (stockItemId: string) => [...STOCK, 'lookup', 'option', stockItemId] as const,
  categorySearch: (search: string) => [...STOCK, 'category-lookup', 'search', search] as const,
  categoryOption: (categoryId: string) => [...STOCK, 'category-lookup', 'option', categoryId] as const,
}
