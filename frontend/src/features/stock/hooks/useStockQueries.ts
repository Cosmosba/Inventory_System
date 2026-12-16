import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getStockItem, listStockItems, listStockMovements } from '../api/stockApi'
import { stockQueryKeys } from '../api/stockQueryKeys'
import type { StockItemListParams, StockMovementListParams } from '../types/stock.types'

/** One page of the stock register. The previous page stays visible while the next one loads. */
export function useStockItemList(params: StockItemListParams) {
  return useQuery({
    queryKey: stockQueryKeys.list(params),
    queryFn: ({ signal }) => listStockItems(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useStockItemDetails(stockItemId: string) {
  return useQuery({
    queryKey: stockQueryKeys.details(stockItemId),
    queryFn: ({ signal }) => getStockItem(stockItemId, signal),
  })
}

/** One page of the movement ledger. */
export function useStockMovementList(params: StockMovementListParams) {
  return useQuery({
    queryKey: stockQueryKeys.movements(params),
    queryFn: ({ signal }) => listStockMovements(params, signal),
    placeholderData: keepPreviousData,
  })
}
