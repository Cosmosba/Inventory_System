/**
 * Location records as returned by /api/locations
 * (server/src/services/locationService.ts). Timestamps are ISO-8601 strings.
 */

/** An item of GET /api/locations. */
export interface Location {
  id: string
  name: string
  building: string | null
  room: string | null
  departmentId: string | null
  department: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

/** GET /api/locations/:id adds the number of related records. */
export interface LocationDetails extends Location {
  _count: { employees: number; assets: number }
}

/** Query parameters of GET /api/locations. No sorting is offered (ordered by name). */
export interface LocationListParams {
  search: string
  /** '' for all departments. */
  departmentId: string
  page: number
  pageSize: number
}

/** POST /api/locations body. Optional fields are omitted when empty. */
export interface CreateLocationRequest {
  name: string
  building?: string
  room?: string
  departmentId?: string
}

/** PATCH /api/locations/:id body: only the fields being changed. null clears a field. */
export interface UpdateLocationRequest {
  name?: string
  building?: string | null
  room?: string | null
  departmentId?: string | null
}
