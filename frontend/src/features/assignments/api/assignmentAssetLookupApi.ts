import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'

/**
 * Asset options for the assignment screens, from /api/assets (requires
 * assets.view). Only the fields a picker shows are read.
 */

export const ASSET_LOOKUP_PAGE_SIZE = 25

interface AssetLookupRecord {
  id: string
  assetTag: string
  name: string
  serialNumber: string | null
  category: { name: string }
}

/** Labelled by asset tag; the name, category and serial number tell similar assets apart. */
export function toAssetOption(asset: AssetLookupRecord): LookupOption {
  return {
    value: asset.id,
    label: asset.assetTag,
    description: [asset.name, asset.category.name, asset.serialNumber ? `S/N ${asset.serialNumber}` : null]
      .filter(Boolean)
      .join(' · '),
  }
}

export interface AssetLookupResult {
  options: LookupOption[]
  total: number
}

/**
 * GET /api/assets?search=… as options. With `availableOnly`, only assets with
 * the status Available are listed: the backend assigns no other.
 */
export async function searchAssetOptions(
  search: string,
  availableOnly: boolean,
  signal?: AbortSignal,
): Promise<AssetLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<AssetLookupRecord>>>('/assets', {
    query: {
      search: search.trim(),
      status: availableOnly ? 'AVAILABLE' : undefined,
      sortBy: 'assetTag',
      sortOrder: 'asc',
      page: 1,
      pageSize: ASSET_LOOKUP_PAGE_SIZE,
    },
    signal,
  })
  return { options: response.data.items.map(toAssetOption), total: response.data.total }
}

/** GET /api/assets/:id as an option, to label an asset filter that arrived in the URL. */
export async function fetchAssetOption(assetId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ asset: AssetLookupRecord }>>(
    `/assets/${encodeURIComponent(assetId)}`,
    { signal },
  )
  return toAssetOption(response.data.asset)
}
