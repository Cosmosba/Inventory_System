/**
 * Employee records as returned by /api/employees
 * (server/src/services/employeeService.ts). Timestamps are ISO-8601 strings.
 *
 * `id` is the internal, permanent identifier used for every relationship
 * (department manager, assignments, user accounts). `employeeNumber` is the
 * official number, which is optional: National Service personnel and others
 * may have none, and it can be added later.
 */

/** EmployeeStatus enum (docs/api-reference.md §6). */
export const EMPLOYEE_STATUSES = ['ACTIVE', 'INACTIVE', 'TRANSFERRED', 'TERMINATED'] as const
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number]

export function isEmployeeStatus(value: string): value is EmployeeStatus {
  return (EMPLOYEE_STATUSES as readonly string[]).includes(value)
}

/** An item of GET /api/employees. */
export interface Employee {
  id: string
  /** null when the person has no official employee number. */
  employeeNumber: string | null
  firstName: string
  lastName: string
  /** Unique; stored in lower case. */
  email: string
  phone: string | null
  jobTitle: string | null
  status: EmployeeStatus
  departmentId: string | null
  locationId: string | null
  department: { id: string; name: string } | null
  location: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

/** One recorded department transfer. */
export interface EmployeeDepartmentTransfer {
  id: string
  fromDepartmentId: string | null
  toDepartmentId: string
  /** A calendar date sent as midnight UTC. */
  effectiveDate: string
  reason: string | null
  createdAt: string
  fromDepartment: { name: string } | null
  toDepartment: { name: string }
}

/** GET /api/employees/:id adds the transfer history and the linked user account, if any. */
export interface EmployeeDetails extends Employee {
  departmentHistory: EmployeeDepartmentTransfer[]
  user: { id: string; username: string; isActive: boolean } | null
}

/** Query parameters of GET /api/employees. No sorting is offered (ordered by last name, then first name). */
export interface EmployeeListParams {
  search: string
  /** '' for all statuses. */
  status: EmployeeStatus | ''
  /** '' for all departments. */
  departmentId: string
  page: number
  pageSize: number
}

/** POST /api/employees body. The status is always ACTIVE on creation; optional fields are omitted when empty. */
export interface CreateEmployeeRequest {
  employeeNumber?: string
  firstName: string
  lastName: string
  email: string
  phone?: string
  jobTitle?: string
  departmentId?: string
  locationId?: string
}

/**
 * PATCH /api/employees/:id body: only the fields being changed; null clears a
 * field. The department cannot be changed here (see TransferEmployeeRequest),
 * nor the status (see ChangeEmployeeStatusRequest).
 */
export interface UpdateEmployeeRequest {
  employeeNumber?: string | null
  firstName?: string
  lastName?: string
  email?: string
  phone?: string | null
  jobTitle?: string | null
  locationId?: string | null
}

/** PATCH /api/employees/:id/status body. Any status other than the current one is accepted. */
export interface ChangeEmployeeStatusRequest {
  status: EmployeeStatus
  reason?: string
}

/** POST /api/employees/:id/transfer body: moves the employee and records the move in the history. */
export interface TransferEmployeeRequest {
  toDepartmentId: string
  /** YYYY-MM-DD */
  effectiveDate: string
  reason?: string
}
