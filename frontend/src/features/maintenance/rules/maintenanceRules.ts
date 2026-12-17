import type { AssetStatus } from '@/features/assets'
import type { MaintenanceRecord, MaintenanceStatus } from '../types/maintenance.types'

/**
 * Workflow rules of server/src/services/maintenanceService.ts:
 * - Only an Available asset can be sent for maintenance; an asset has at most
 *   one open record. Opening a record makes the asset Under maintenance.
 * - Work can be started (REPORTED → IN_PROGRESS) once.
 * - An open record (Reported or In progress) can be edited, resolved or
 *   cancelled. Resolving and cancelling both make the asset Available.
 * - Resolved and cancelled records are closed: they cannot be changed or reopened.
 */

export const OPEN_MAINTENANCE_STATUSES: readonly MaintenanceStatus[] = ['REPORTED', 'IN_PROGRESS']

export function isOpenMaintenance(record: Pick<MaintenanceRecord, 'status'>): boolean {
  return OPEN_MAINTENANCE_STATUSES.includes(record.status)
}

/** The backend accepts a new maintenance record only for an Available asset. */
export function canSendAssetForMaintenance(status: AssetStatus): boolean {
  return status === 'AVAILABLE'
}

/** Why an asset cannot be sent for maintenance now; null when it can. */
export function getMaintenanceBlockReason(status: AssetStatus): string | null {
  switch (status) {
    case 'AVAILABLE':
      return null
    case 'ASSIGNED':
      return 'The asset is assigned. Record its return before sending it for maintenance.'
    case 'UNDER_MAINTENANCE':
      return 'The asset is already under maintenance.'
    case 'RETIRED':
    case 'DISPOSED':
      return 'Retired and disposed assets cannot be sent for maintenance.'
  }
}

export interface MaintenanceActionPermissions {
  update: boolean
  close: boolean
}

export interface AvailableMaintenanceActions {
  edit: boolean
  start: boolean
  resolve: boolean
  cancel: boolean
}

/** The actions offered for a record, by its status and the user's permissions. */
export function getAvailableMaintenanceActions(
  permissions: MaintenanceActionPermissions,
  record: Pick<MaintenanceRecord, 'status'>,
): AvailableMaintenanceActions {
  const open = isOpenMaintenance(record)
  return {
    edit: open && permissions.update,
    start: record.status === 'REPORTED' && permissions.update,
    resolve: open && permissions.close,
    cancel: open && permissions.close,
  }
}
