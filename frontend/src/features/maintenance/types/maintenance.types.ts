import type { AssetCondition, AssetStatus } from '@/features/assets'

/**
 * Maintenance records as returned by /api/maintenance
 * (server/src/services/maintenanceService.ts, MAINTENANCE_SELECT).
 *
 * A record belongs to one asset and moves REPORTED → IN_PROGRESS →
 * RESOLVED, or is CANCELLED while open. The reported, started and resolved
 * dates are calendar dates (DATE columns, sent as midnight UTC); the started
 * and resolved dates are set by the backend, never entered. `repairCost` is a
 * DECIMAL(10,2) sent as a string, with no currency. The backend records no
 * maintenance type, expected completion date or service provider; the
 * technician is free text.
 */

/** MaintenanceStatus enum (prisma/schema.prisma), in workflow order. */
export const MAINTENANCE_STATUSES = ['REPORTED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'] as const
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number]

export interface MaintenanceRecord {
  id: string
  assetId: string
  problemDescription: string
  repairDescription: string | null
  status: MaintenanceStatus
  /** Calendar date, midnight UTC. */
  reportedDate: string
  /** Set by the backend when work starts. */
  startedDate: string | null
  /** Set by the backend when the record is resolved (not when cancelled). */
  resolvedDate: string | null
  repairCost: string | number | null
  technician: string | null
  assignedToUserId: string | null
  notes: string | null
  createdByUserId: string | null
  createdAt: string
  updatedAt: string
  /** The asset's current state (not its state when the record was opened). */
  asset: {
    id: string
    assetTag: string
    name: string
    status: AssetStatus
    condition: AssetCondition
    category: { id: string; name: string }
  }
  assignedTo: { id: string; username: string } | null
  createdBy: { id: string; username: string } | null
}

/** Sort fields accepted by GET /api/maintenance (`sortBy`); without one the backend orders by createdAt. */
export const MAINTENANCE_SORT_FIELDS = [
  'reportedDate',
  'startedDate',
  'resolvedDate',
  'status',
  'createdAt',
  'updatedAt',
] as const
export type MaintenanceSortField = (typeof MAINTENANCE_SORT_FIELDS)[number]

/** Query parameters of GET /api/maintenance. '' means "not filtered". */
export interface MaintenanceListParams {
  search: string
  status: MaintenanceStatus | ''
  assetId: string
  sortBy: MaintenanceSortField
  sortOrder: 'asc' | 'desc'
  page: number
  pageSize: number
}

/** POST /api/maintenance. The record starts as REPORTED and the asset becomes Under maintenance. */
export interface OpenMaintenanceRequest {
  assetId: string
  problemDescription: string
  /** YYYY-MM-DD */
  reportedDate: string
  technician?: string
  assignedToUserId?: string
  notes?: string
}

/**
 * PATCH /api/maintenance/:id, open records only. `status: 'IN_PROGRESS'` is
 * the only transition it accepts (from REPORTED); the problem description,
 * reported date and asset cannot be changed.
 */
export interface UpdateMaintenanceRequest {
  repairDescription?: string | null
  technician?: string | null
  assignedToUserId?: string | null
  repairCost?: number | null
  notes?: string | null
  status?: 'IN_PROGRESS'
}

/**
 * PATCH /api/maintenance/:id/resolve. The asset becomes Available; its
 * condition becomes `resolvedCondition` when given. A field that is sent
 * replaces the stored value (notes are not appended).
 */
export interface ResolveMaintenanceRequest {
  resolvedCondition?: AssetCondition
  repairCost?: number | null
  repairDescription?: string | null
  notes?: string | null
}

/** PATCH /api/maintenance/:id/cancel. The asset becomes Available. Notes, when sent, replace the stored notes. */
export interface CancelMaintenanceRequest {
  notes?: string | null
}

/** A user who can be made responsible for a record (GET /api/users, requires users.view). */
export interface MaintenanceUserOption {
  id: string
  username: string
  isActive: boolean
  employee: { firstName: string; lastName: string } | null
}
