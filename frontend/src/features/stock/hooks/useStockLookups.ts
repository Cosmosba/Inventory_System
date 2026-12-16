import { keepPreviousData, useQuery } from '@tanstack/react-query'
import {
  fetchStockCategoryOption,
  fetchStockItemOption,
  searchStockCategoryOptions,
  searchStockItemOptions,
} from '../api/stockLookupApi'
import { stockQueryKeys } from '../api/stockQueryKeys'

/** Stock item options for a (debounced) search. Loads only while `enabled`, i.e. while the picker is open. */
export function useStockItemLookup(search: string, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: stockQueryKeys.itemSearch(normalizedSearch),
    queryFn: ({ signal }) => searchStockItemOptions(normalizedSearch, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** The label of a stock item known only by id (e.g. from a URL filter). Disabled for ''. */
export function useStockItemOption(stockItemId: string) {
  return useQuery({
    queryKey: stockQueryKeys.itemOption(stockItemId),
    queryFn: ({ signal }) => fetchStockItemOption(stockItemId, signal),
    enabled: stockItemId !== '',
  })
}

export function useStockCategoryLookup(search: string, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: stockQueryKeys.categorySearch(normalizedSearch),
    queryFn: ({ signal }) => searchStockCategoryOptions(normalizedSearch, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useStockCategoryOption(categoryId: string) {
  return useQuery({
    queryKey: stockQueryKeys.categoryOption(categoryId),
    queryFn: ({ signal }) => fetchStockCategoryOption(categoryId, signal),
    enabled: categoryId !== '',
    staleTime: 5 * 60_000,
  })
}
