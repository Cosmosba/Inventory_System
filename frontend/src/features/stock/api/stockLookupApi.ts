import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import { formatCount } from '@/lib/formatting/numberFormatting'
import type { StockCategorySummary, StockItem } from '../types/stock.types'

/**
 * Options for the stock pickers: stock items (from /api/stock, requires
 * stock.view) and stock categories (from /api/asset-categories, requires
 * asset_categories.view). Stock items may only belong to non-serialized
 * categories; serialized categories hold individually tracked assets.
 */

export const STOCK_LOOKUP_PAGE_SIZE = 25

/** Labelled by name; the SKU and the balance tell similar items apart. */
export function toStockItemOption(item: StockItem): LookupOption {
  return {
    value: item.id,
    label: item.name,
    description: `${item.sku} · ${formatCount(item.currentQuantity)} ${item.unit} in stock`,
  }
}

export interface StockLookupResult {
  options: LookupOption[]
  total: number
}

/** GET /api/stock?search=… as options. */
export async function searchStockItemOptions(search: string, signal?: AbortSignal): Promise<StockLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<StockItem>>>('/stock', {
    query: { search: search.trim(), page: 1, pageSize: STOCK_LOOKUP_PAGE_SIZE },
    signal,
  })
  return { options: response.data.items.map(toStockItemOption), total: response.data.total }
}

/** GET /api/stock/:id as an option, to label a stock item filter that arrived in the URL. */
export async function fetchStockItemOption(stockItemId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ stockItem: StockItem }>>(
    `/stock/${encodeURIComponent(stockItemId)}`,
    { signal },
  )
  return toStockItemOption(response.data.stockItem)
}

function toStockCategoryOption(category: StockCategorySummary): LookupOption {
  return { value: category.id, label: category.name }
}

/** GET /api/asset-categories?isSerialized=false&search=… as options. */
export async function searchStockCategoryOptions(search: string, signal?: AbortSignal): Promise<StockLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<StockCategorySummary>>>('/asset-categories', {
    query: { search: search.trim(), isSerialized: 'false', page: 1, pageSize: STOCK_LOOKUP_PAGE_SIZE },
    signal,
  })
  return { options: response.data.items.map(toStockCategoryOption), total: response.data.total }
}

/** GET /api/asset-categories/:id as an option, to label a category filter that arrived in the URL. */
export async function fetchStockCategoryOption(categoryId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ category: StockCategorySummary }>>(
    `/asset-categories/${encodeURIComponent(categoryId)}`,
    { signal },
  )
  return toStockCategoryOption(response.data.category)
}
