import { usePermissions } from '@/features/auth'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'

export interface ImportPermissions {
  /** Batch history, rows, results, templates and error reports (imports.view). */
  view: boolean
  /** Upload, validate, execute and reset batches (imports.execute). */
  execute: boolean
  /** May open the page of a record type (to link an imported row to the record it created). */
  canOpen: (permission: PermissionName) => boolean
}

/** What the user may do with imports, by the backend's permission names. */
export function useImportPermissions(): ImportPermissions {
  const { can } = usePermissions()
  return {
    view: can(PERMISSIONS.importsView),
    execute: can(PERMISSIONS.importsExecute),
    canOpen: can,
  }
}
