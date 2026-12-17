import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  CancelMaintenanceRequest,
  MaintenanceListParams,
  MaintenanceRecord,
  OpenMaintenanceRequest,
  ResolveMaintenanceRequest,
  UpdateMaintenanceRequest,
} from '../types/maintenance.types'

/**
 * Calls to /api/maintenance: list, details, an asset's history, open,
 * update (including starting work), resolve and cancel. Records cannot be
 * deleted or reopened.
 */

type RecordResponse = ApiSuccessResponse<{ record: MaintenanceRecord }>

function recordPath(maintenanceId: string, suffix = ''): string {
  return `/maintenance/${encodeURIComponent(maintenanceId)}${suffix}`
}

/**
 * GET /api/maintenance — requires maintenance.view. Search covers the problem
 * and repair descriptions, the technician and the asset's tag and name.
 */
export async function listMaintenance(
  params: MaintenanceListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<MaintenanceRecord>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<MaintenanceRecord>>>('/maintenance', {
    query: {
      search: params.search.trim() || undefined,
      status: params.status || undefined,
      assetId: params.assetId || undefined,
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/maintenance/:id — requires maintenance.view. */
export async function getMaintenanceRecord(maintenanceId: string, signal?: AbortSignal): Promise<MaintenanceRecord> {
  const response = await apiClient.get<RecordResponse>(recordPath(maintenanceId), { signal })
  return response.data.record
}

/**
 * GET /api/maintenance/asset/:assetId — requires maintenance.view. Every
 * record of the asset, most recently reported first (not paginated).
 */
export async function listAssetMaintenance(assetId: string, signal?: AbortSignal): Promise<MaintenanceRecord[]> {
  const response = await apiClient.get<ApiSuccessResponse<{ records: MaintenanceRecord[] }>>(
    `/maintenance/asset/${encodeURIComponent(assetId)}`,
    { signal },
  )
  return response.data.records
}

/** POST /api/maintenance — requires maintenance.create. Only an Available asset can be sent for maintenance. */
export async function openMaintenance(body: OpenMaintenanceRequest): Promise<MaintenanceRecord> {
  const response = await apiClient.post<RecordResponse>('/maintenance', body)
  return response.data.record
}

/** PATCH /api/maintenance/:id — requires maintenance.update. */
export async function updateMaintenance(maintenanceId: string, body: UpdateMaintenanceRequest): Promise<MaintenanceRecord> {
  const response = await apiClient.patch<RecordResponse>(recordPath(maintenanceId), body)
  return response.data.record
}

/** PATCH /api/maintenance/:id/resolve — requires maintenance.close. */
export async function resolveMaintenance(
  maintenanceId: string,
  body: ResolveMaintenanceRequest,
): Promise<MaintenanceRecord> {
  const response = await apiClient.patch<RecordResponse>(recordPath(maintenanceId, '/resolve'), body)
  return response.data.record
}

/** PATCH /api/maintenance/:id/cancel — requires maintenance.close. */
export async function cancelMaintenance(
  maintenanceId: string,
  body: CancelMaintenanceRequest,
): Promise<MaintenanceRecord> {
  const response = await apiClient.patch<RecordResponse>(recordPath(maintenanceId, '/cancel'), body)
  return response.data.record
}
