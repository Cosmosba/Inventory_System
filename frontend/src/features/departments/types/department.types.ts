/**
 * Department records as returned by /api/departments
 * (server/src/services/departmentService.ts). Timestamps are ISO-8601 strings.
 */

/** The department's manager: an employee, referenced by internal id. */
export interface DepartmentManager {
  id: string
  firstName: string
  lastName: string
}

/** An item of GET /api/departments. */
export interface Department {
  id: string
  name: string
  /** Unique, stored in upper case by the backend. */
  code: string
  managerEmployeeId: string | null
  manager: DepartmentManager | null
  createdAt: string
  updatedAt: string
}

/** GET /api/departments/:id adds the number of related records. */
export interface DepartmentDetails extends Department {
  _count: { employees: number; locations: number }
}

/** Query parameters of GET /api/departments. The endpoint has no other filters and no sorting (ordered by name). */
export interface DepartmentListParams {
  search: string
  page: number
  pageSize: number
}

/** POST /api/departments body. */
export interface CreateDepartmentRequest {
  name: string
  code: string
  managerEmployeeId?: string
}

/** PATCH /api/departments/:id body: only the fields being changed. null clears the manager. */
export interface UpdateDepartmentRequest {
  name?: string
  code?: string
  managerEmployeeId?: string | null
}
