import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'

export interface MaintenancePermissions {
  view: boolean
  /** May report maintenance for an asset that is already chosen (e.g. on its page). */
  reportKnownAsset: boolean
  /** May report maintenance and pick the asset (the picker needs assets.view). */
  reportAnyAsset: boolean
  /** May edit open records and start work on them. */
  update: boolean
  /** May resolve or cancel open records. */
  close: boolean
  /** May choose the responsible user (the user list needs users.view). */
  assignUser: boolean
  viewAssets: boolean
}

/** What the user may do with maintenance records, by the backend's permission names. */
export function useMaintenancePermissions(): MaintenancePermissions {
  const { can } = usePermissions()
  const create = can(PERMISSIONS.maintenanceCreate)
  return {
    view: can(PERMISSIONS.maintenanceView),
    reportKnownAsset: create,
    reportAnyAsset: create && can(PERMISSIONS.assetsView),
    update: can(PERMISSIONS.maintenanceUpdate),
    close: can(PERMISSIONS.maintenanceClose),
    assignUser: can(PERMISSIONS.usersView),
    viewAssets: can(PERMISSIONS.assetsView),
  }
}
