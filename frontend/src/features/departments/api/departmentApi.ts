import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  CreateDepartmentRequest,
  Department,
  DepartmentDetails,
  DepartmentListParams,
  UpdateDepartmentRequest,
} from '../types/department.types'

/**
 * Calls to /api/departments. The backend offers list, details, create and
 * update; there is no delete or deactivate operation.
 */

function departmentPath(departmentId: string): string {
  return `/departments/${encodeURIComponent(departmentId)}`
}

/** GET /api/departments — requires departments.view. */
export async function listDepartments(
  params: DepartmentListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<Department>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Department>>>('/departments', {
    query: { search: params.search, page: params.page, pageSize: params.pageSize },
    signal,
  })
  return response.data
}

/** GET /api/departments/:id — requires departments.view. */
export async function getDepartment(departmentId: string, signal?: AbortSignal): Promise<DepartmentDetails> {
  const response = await apiClient.get<ApiSuccessResponse<{ department: DepartmentDetails }>>(
    departmentPath(departmentId),
    { signal },
  )
  return response.data.department
}

/** POST /api/departments — requires departments.create. */
export async function createDepartment(body: CreateDepartmentRequest): Promise<DepartmentDetails> {
  const response = await apiClient.post<ApiSuccessResponse<{ department: DepartmentDetails }>>('/departments', body)
  return response.data.department
}

/** PATCH /api/departments/:id — requires departments.update. */
export async function updateDepartment(
  departmentId: string,
  body: UpdateDepartmentRequest,
): Promise<DepartmentDetails> {
  const response = await apiClient.patch<ApiSuccessResponse<{ department: DepartmentDetails }>>(
    departmentPath(departmentId),
    body,
  )
  return response.data.department
}
