import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  ChangeEmployeeStatusRequest,
  CreateEmployeeRequest,
  Employee,
  EmployeeDetails,
  EmployeeListParams,
  TransferEmployeeRequest,
  UpdateEmployeeRequest,
} from '../types/employee.types'

/**
 * Calls to /api/employees. The backend offers list, details, create, update,
 * status change and department transfer; there is no delete operation.
 */

type EmployeeResponse = ApiSuccessResponse<{ employee: EmployeeDetails }>

function employeePath(employeeId: string, suffix = ''): string {
  return `/employees/${encodeURIComponent(employeeId)}${suffix}`
}

/** GET /api/employees — requires employees.view. Filters: search, status, departmentId. */
export async function listEmployees(
  params: EmployeeListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<Employee>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Employee>>>('/employees', {
    query: {
      search: params.search,
      status: params.status,
      departmentId: params.departmentId,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/employees/:id — requires employees.view. */
export async function getEmployee(employeeId: string, signal?: AbortSignal): Promise<EmployeeDetails> {
  const response = await apiClient.get<EmployeeResponse>(employeePath(employeeId), { signal })
  return response.data.employee
}

/** POST /api/employees — requires employees.create. */
export async function createEmployee(body: CreateEmployeeRequest): Promise<EmployeeDetails> {
  const response = await apiClient.post<EmployeeResponse>('/employees', body)
  return response.data.employee
}

/** PATCH /api/employees/:id — requires employees.update. */
export async function updateEmployee(employeeId: string, body: UpdateEmployeeRequest): Promise<EmployeeDetails> {
  const response = await apiClient.patch<EmployeeResponse>(employeePath(employeeId), body)
  return response.data.employee
}

/** PATCH /api/employees/:id/status — requires employees.change_status. */
export async function changeEmployeeStatus(
  employeeId: string,
  body: ChangeEmployeeStatusRequest,
): Promise<EmployeeDetails> {
  const response = await apiClient.patch<EmployeeResponse>(employeePath(employeeId, '/status'), body)
  return response.data.employee
}

/**
 * POST /api/employees/:id/transfer — requires employees.transfer.
 * The returned record's departmentHistory does not yet include this transfer
 * (the backend reads it before recording the move), so callers refetch the
 * employee instead of using it.
 */
export async function transferEmployee(employeeId: string, body: TransferEmployeeRequest): Promise<EmployeeDetails> {
  const response = await apiClient.post<EmployeeResponse>(employeePath(employeeId, '/transfer'), body)
  return response.data.employee
}
