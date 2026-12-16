import type { AssetCondition, AssetStatus } from '@/features/assets'

/**
 * Asset assignments as returned by /api/assignments
 * (server/src/services/assignmentService.ts, ASSIGNMENT_SELECT).
 *
 * An assignment always issues an asset to one employee. The backend records
 * the employee's department at that moment (`department`), so an assignment
 * is never made to a department directly. An assignment is open (the asset is
 * with the employee) until it is returned (`returnedAt`).
 */
export interface Assignment {
  id: string
  assetId: string
  employeeId: string
  /** The employee's department when the asset was assigned (a snapshot). */
  departmentId: string | null
  /** Where the asset is kept while assigned, if recorded. */
  locationId: string | null
  assignedAt: string
  /** null while the assignment is open. */
  returnedAt: string | null
  notes: string | null
  assignedByUserId: string | null
  returnedByUserId: string | null
  /** Optional due date set when assigning (a calendar date sent as midnight UTC). */
  expectedReturnDate: string | null
  returnCondition: AssetCondition | null
  returnNotes: string | null
  createdAt: string
  asset: {
    id: string
    assetTag: string
    name: string
    /** The asset's status now, not at the time of the assignment. */
    status: AssetStatus
    condition: AssetCondition
    category: { id: string; name: string }
  }
  employee: {
    id: string
    firstName: string
    lastName: string
    employeeNumber: string | null
    /** The employee's employment status now. */
    status: string
  }
  department: { id: string; name: string; code: string } | null
  location: { id: string; name: string; building: string | null; room: string | null } | null
  assignedBy: { id: string; username: string } | null
  returnedBy: { id: string; username: string } | null
}

/** Open = not yet returned. */
export type AssignmentState = 'open' | 'returned'

/** Query parameters of GET /api/assignments used by the list. '' means "not filtered". */
export interface AssignmentListParams {
  /** '' for all; otherwise open or returned assignments only (the backend's `open` parameter). */
  state: AssignmentState | ''
  assetId: string
  employeeId: string
  /** YYYY-MM-DD bounds on the assignment date, inclusive. */
  dateFrom: string
  dateTo: string
  /** By assignment date. */
  sortOrder: 'asc' | 'desc'
  page: number
  pageSize: number
}

/**
 * POST /api/assignments body. The asset must be available and the employee
 * active; optional fields are omitted when empty.
 */
export interface AssignAssetRequest {
  assetId: string
  employeeId: string
  locationId?: string
  /** YYYY-MM-DD */
  expectedReturnDate?: string
  notes?: string
}

/**
 * POST /api/assignments/:id/return body. The return time is recorded by the
 * backend; the condition becomes the asset's condition.
 */
export interface ReturnAssetRequest {
  returnCondition: AssetCondition
  returnNotes?: string
}
