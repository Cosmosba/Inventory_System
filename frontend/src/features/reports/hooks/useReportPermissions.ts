import { useCallback } from 'react'
import { getModule, type ModuleId } from '@/config/moduleRegistry'
import { usePermissions } from '@/features/auth'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'

export interface ReportPermissions {
  /** Report pages (reports.view). */
  view: boolean
  /** File exports (reports.export), a separate permission from viewing. */
  export: boolean
  can: (permission: PermissionName) => boolean
  /** The module is built and the user may open it (for links from report figures). */
  canOpenModule: (id: ModuleId) => boolean
}

export function useReportPermissions(): ReportPermissions {
  const { can, meets } = usePermissions()
  const canOpenModule = useCallback(
    (id: ModuleId) => {
      const appModule = getModule(id)
      return appModule.status === 'available' && meets(appModule.requirement)
    },
    [meets],
  )
  return {
    view: can(PERMISSIONS.reportsView),
    export: can(PERMISSIONS.reportsExport),
    can,
    canOpenModule,
  }
}
