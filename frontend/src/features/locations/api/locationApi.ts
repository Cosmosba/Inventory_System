import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  CreateLocationRequest,
  Location,
  LocationDetails,
  LocationListParams,
  UpdateLocationRequest,
} from '../types/location.types'

/**
 * Calls to /api/locations. The backend offers list, details, create and
 * update; there is no delete or deactivate operation.
 */

function locationPath(locationId: string): string {
  return `/locations/${encodeURIComponent(locationId)}`
}

/** GET /api/locations — requires locations.view. Filters: search, departmentId. */
export async function listLocations(
  params: LocationListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<Location>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Location>>>('/locations', {
    query: {
      search: params.search,
      departmentId: params.departmentId,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/locations/:id — requires locations.view. */
export async function getLocation(locationId: string, signal?: AbortSignal): Promise<LocationDetails> {
  const response = await apiClient.get<ApiSuccessResponse<{ location: LocationDetails }>>(locationPath(locationId), {
    signal,
  })
  return response.data.location
}

/** POST /api/locations — requires locations.create. */
export async function createLocation(body: CreateLocationRequest): Promise<LocationDetails> {
  const response = await apiClient.post<ApiSuccessResponse<{ location: LocationDetails }>>('/locations', body)
  return response.data.location
}

/** PATCH /api/locations/:id — requires locations.update. */
export async function updateLocation(locationId: string, body: UpdateLocationRequest): Promise<LocationDetails> {
  const response = await apiClient.patch<ApiSuccessResponse<{ location: LocationDetails }>>(
    locationPath(locationId),
    body,
  )
  return response.data.location
}
