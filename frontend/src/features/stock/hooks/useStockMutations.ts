import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ORGANISATION_DEPENDENT_QUERY_ROOTS, PROCUREMENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import { adjustStock, createStockItem, disposeStock, issueStock, returnStock, updateStockItem } from '../api/stockApi'
import type {
  AdjustStockRequest,
  CreateStockItemRequest,
  DisposeStockRequest,
  IssueOrReturnStockRequest,
  UpdateStockItemRequest,
} from '../types/stock.types'

/**
 * Every stock change refetches all stock data (the item, the register, the
 * movement ledger and the pickers, which share one root) and the dashboard's
 * reports, which count items, units and low stock. Item changes also
 * refresh purchases, whose lines show the stock item's name and unit.
 * Also used after a rejected request, which usually means the data on screen
 * is out of date (e.g. someone else issued stock meanwhile).
 */
export function refreshAfterStockChange(queryClient: QueryClient, options: { includePurchases?: boolean } = {}): Promise<void> {
  const roots: (readonly string[])[] = [ORGANISATION_DEPENDENT_QUERY_ROOTS.stock, ORGANISATION_DEPENDENT_QUERY_ROOTS.reports]
  if (options.includePurchases) roots.push(PROCUREMENT_QUERY_ROOTS.purchases)
  return Promise.all(roots.map((queryKey) => queryClient.invalidateQueries({ queryKey }))).then(() => undefined)
}

export function useCreateStockItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateStockItemRequest) => createStockItem(body),
    onSettled: () => refreshAfterStockChange(queryClient),
  })
}

export function useUpdateStockItem(stockItemId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateStockItemRequest) => updateStockItem(stockItemId, body),
    onSettled: () => refreshAfterStockChange(queryClient, { includePurchases: true }),
  })
}

export type StockMovementRequest =
  | { kind: 'issue'; body: IssueOrReturnStockRequest }
  | { kind: 'return'; body: IssueOrReturnStockRequest }
  | { kind: 'adjust'; body: AdjustStockRequest }
  | { kind: 'dispose'; body: DisposeStockRequest }

function postMovement(stockItemId: string, request: StockMovementRequest) {
  switch (request.kind) {
    case 'issue':
      return issueStock(stockItemId, request.body)
    case 'return':
      return returnStock(stockItemId, request.body)
    case 'adjust':
      return adjustStock(stockItemId, request.body)
    case 'dispose':
      return disposeStock(stockItemId, request.body)
  }
}

/** Records one movement through its dedicated endpoint; the backend updates the balance. */
export function useRecordStockMovement(stockItemId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: StockMovementRequest) => postMovement(stockItemId, request),
    onSettled: () => refreshAfterStockChange(queryClient),
  })
}
