import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type { AssetCategorySummary } from '../types/asset.types'

/**
 * Asset category options for the asset screens, from /api/asset-categories
 * (requires asset_categories.view). Only serialized categories are offered:
 * the backend registers assets in serialized categories only; the others
 * hold quantity-managed stock.
 */

export const CATEGORY_LOOKUP_PAGE_SIZE = 25

export function toAssetCategoryOption(category: AssetCategorySummary): LookupOption {
  return {
    value: category.id,
    label: category.name,
    description: category.tagPrefix ? `Tag prefix ${category.tagPrefix}` : undefined,
  }
}

export interface AssetCategoryLookupResult {
  options: LookupOption[]
  total: number
}

/** GET /api/asset-categories?isSerialized=true&search=…&pageSize=25 */
export async function searchAssetCategoryOptions(
  search: string,
  signal?: AbortSignal,
): Promise<AssetCategoryLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<AssetCategorySummary>>>(
    '/asset-categories',
    {
      query: { search: search.trim(), isSerialized: 'true', page: 1, pageSize: CATEGORY_LOOKUP_PAGE_SIZE },
      signal,
    },
  )
  return { options: response.data.items.map(toAssetCategoryOption), total: response.data.total }
}

/** GET /api/asset-categories/:id as an option, to label a category filter that arrived in the URL. */
export async function fetchAssetCategoryOption(categoryId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ category: AssetCategorySummary }>>(
    `/asset-categories/${encodeURIComponent(categoryId)}`,
    { signal },
  )
  return toAssetCategoryOption(response.data.category)
}
