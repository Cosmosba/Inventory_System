import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  Asset,
  AssetDetails,
  AssetListParams,
  RegisterAssetRequest,
  UpdateAssetRequest,
} from '../types/asset.types'

/**
 * Calls to /api/assets. The backend offers list, details, registration,
 * update, retire and dispose; there is no delete operation. Assignment and
 * return are separate endpoints (/api/assignments) and are not used here.
 */

type AssetResponse = ApiSuccessResponse<{ asset: AssetDetails }>
type LifecycleResponse = ApiSuccessResponse<{ asset: Asset }>

function assetPath(assetId: string, suffix = ''): string {
  return `/assets/${encodeURIComponent(assetId)}${suffix}`
}

/**
 * GET /api/assets — requires assets.view. Search covers asset tag, name,
 * serial number, manufacturer and model.
 */
export async function listAssets(params: AssetListParams, signal?: AbortSignal): Promise<PaginatedResult<Asset>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Asset>>>('/assets', {
    query: {
      search: params.search,
      status: params.status,
      categoryId: params.categoryId,
      departmentId: params.departmentId,
      locationId: params.locationId,
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/assets/:id — requires assets.view. */
export async function getAsset(assetId: string, signal?: AbortSignal): Promise<AssetDetails> {
  const response = await apiClient.get<AssetResponse>(assetPath(assetId), { signal })
  return response.data.asset
}

/** POST /api/assets — requires assets.register. The response carries the generated asset tag. */
export async function registerAsset(body: RegisterAssetRequest): Promise<Asset> {
  const response = await apiClient.post<LifecycleResponse>('/assets', body)
  return response.data.asset
}

/** PATCH /api/assets/:id — requires assets.update. Rejected (409) for retired or disposed assets. */
export async function updateAsset(assetId: string, body: UpdateAssetRequest): Promise<Asset> {
  const response = await apiClient.patch<LifecycleResponse>(assetPath(assetId), body)
  return response.data.asset
}

/** PATCH /api/assets/:id/retire — requires assets.retire. No body. */
export async function retireAsset(assetId: string): Promise<Asset> {
  const response = await apiClient.patch<LifecycleResponse>(assetPath(assetId, '/retire'))
  return response.data.asset
}

/** PATCH /api/assets/:id/dispose — requires assets.dispose. No body. */
export async function disposeAsset(assetId: string): Promise<Asset> {
  const response = await apiClient.patch<LifecycleResponse>(assetPath(assetId, '/dispose'))
  return response.data.asset
}
