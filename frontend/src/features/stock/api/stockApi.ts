import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  AdjustStockRequest,
  CreateStockItemRequest,
  DisposeStockRequest,
  IssueOrReturnStockRequest,
  StockItem,
  StockItemDetails,
  StockItemListParams,
  StockMovement,
  StockMovementListParams,
  UpdateStockItemRequest,
} from '../types/stock.types'

/**
 * Calls to /api/stock: the stock item register, the movement ledger, item
 * create/update, and the four movement operations. Quantities change only
 * through the movement operations (and purchase receiving); the item update
 * does not accept a quantity.
 */

type StockItemResponse<TItem = StockItem> = ApiSuccessResponse<{ stockItem: TItem }>
type MovementResponse = ApiSuccessResponse<{ movement: StockMovement }>

function stockItemPath(stockItemId: string, suffix = ''): string {
  return `/stock/${encodeURIComponent(stockItemId)}${suffix}`
}

/**
 * GET /api/stock — requires stock.view. Searches name and SKU (and notes,
 * except with lowStock), filters by category and low stock. The backend
 * orders items by name; it offers no other sort.
 */
export async function listStockItems(params: StockItemListParams, signal?: AbortSignal): Promise<PaginatedResult<StockItem>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<StockItem>>>('/stock', {
    query: {
      search: params.search.trim(),
      categoryId: params.categoryId,
      lowStock: params.lowStock ? 'true' : undefined,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/stock/:id — requires stock.view. */
export async function getStockItem(stockItemId: string, signal?: AbortSignal): Promise<StockItemDetails> {
  const response = await apiClient.get<StockItemResponse<StockItemDetails>>(stockItemPath(stockItemId), { signal })
  return response.data.stockItem
}

/** GET /api/stock/movements — requires stock.view. Ordered by date. */
export async function listStockMovements(
  params: StockMovementListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<StockMovement>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<StockMovement>>>('/stock/movements', {
    query: {
      stockItemId: params.stockItemId,
      movementType: params.movementType,
      issuedToEmployeeId: params.issuedToEmployeeId,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      sortOrder: params.sortOrder,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** POST /api/stock — requires stock.create_item. The item starts with a quantity of 0. */
export async function createStockItem(body: CreateStockItemRequest): Promise<StockItem> {
  const response = await apiClient.post<StockItemResponse>('/stock', body)
  return response.data.stockItem
}

/** PATCH /api/stock/:id — requires stock.update_item. Never carries a quantity. */
export async function updateStockItem(stockItemId: string, body: UpdateStockItemRequest): Promise<StockItem> {
  const response = await apiClient.patch<StockItemResponse>(stockItemPath(stockItemId), body)
  return response.data.stockItem
}

/** POST /api/stock/:id/issue — requires stock.issue. Rejected (409) when the balance is too low. */
export async function issueStock(stockItemId: string, body: IssueOrReturnStockRequest): Promise<StockMovement> {
  const response = await apiClient.post<MovementResponse>(stockItemPath(stockItemId, '/issue'), body)
  return response.data.movement
}

/** POST /api/stock/:id/return — requires stock.return. */
export async function returnStock(stockItemId: string, body: IssueOrReturnStockRequest): Promise<StockMovement> {
  const response = await apiClient.post<MovementResponse>(stockItemPath(stockItemId, '/return'), body)
  return response.data.movement
}

/** POST /api/stock/:id/adjust — requires stock.adjust. Rejected (409) when the balance would fall below 0. */
export async function adjustStock(stockItemId: string, body: AdjustStockRequest): Promise<StockMovement> {
  const response = await apiClient.post<MovementResponse>(stockItemPath(stockItemId, '/adjust'), body)
  return response.data.movement
}

/** POST /api/stock/:id/dispose — requires stock.adjust (the backend has no separate dispose permission). */
export async function disposeStock(stockItemId: string, body: DisposeStockRequest): Promise<StockMovement> {
  const response = await apiClient.post<MovementResponse>(stockItemPath(stockItemId, '/dispose'), body)
  return response.data.movement
}
