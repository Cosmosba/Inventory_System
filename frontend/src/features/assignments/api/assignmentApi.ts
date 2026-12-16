import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  AssignAssetRequest,
  Assignment,
  AssignmentListParams,
  ReturnAssetRequest,
} from '../types/assignment.types'

/**
 * Calls to /api/assignments: list, details, an asset's complete history,
 * assign and return. Assignments cannot be edited or deleted.
 */

type AssignmentResponse = ApiSuccessResponse<{ assignment: Assignment }>

function assignmentPath(assignmentId: string, suffix = ''): string {
  return `/assignments/${encodeURIComponent(assignmentId)}${suffix}`
}

/** The backend's `open` parameter: true = open only, false = returned only. */
function toOpenParam(state: AssignmentListParams['state']): string | undefined {
  if (state === 'open') return 'true'
  if (state === 'returned') return 'false'
  return undefined
}

/**
 * GET /api/assignments — requires assignments.view. No text search is
 * offered; filters are the asset, the employee, open/returned and a range of
 * assignment dates. Ordered by assignment date.
 */
export async function listAssignments(
  params: AssignmentListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<Assignment>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Assignment>>>('/assignments', {
    query: {
      open: toOpenParam(params.state),
      assetId: params.assetId,
      employeeId: params.employeeId,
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

/** GET /api/assignments/:id — requires assignments.view. */
export async function getAssignment(assignmentId: string, signal?: AbortSignal): Promise<Assignment> {
  const response = await apiClient.get<AssignmentResponse>(assignmentPath(assignmentId), { signal })
  return response.data.assignment
}

/**
 * GET /api/assignments/asset/:assetId — requires assignments.view. Every
 * assignment of the asset, open and returned, newest first (not paginated).
 */
export async function listAssetAssignmentHistory(assetId: string, signal?: AbortSignal): Promise<Assignment[]> {
  const response = await apiClient.get<ApiSuccessResponse<{ assignments: Assignment[] }>>(
    `/assignments/asset/${encodeURIComponent(assetId)}`,
    { signal },
  )
  return response.data.assignments
}

/** POST /api/assignments — requires assignments.assign. */
export async function assignAsset(body: AssignAssetRequest): Promise<Assignment> {
  const response = await apiClient.post<AssignmentResponse>('/assignments', body)
  return response.data.assignment
}

/** POST /api/assignments/:id/return — requires assignments.return. */
export async function returnAsset(assignmentId: string, body: ReturnAssetRequest): Promise<Assignment> {
  const response = await apiClient.post<AssignmentResponse>(assignmentPath(assignmentId, '/return'), body)
  return response.data.assignment
}
