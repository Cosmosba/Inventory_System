import { useCallback, useMemo } from 'react'
import { getModule, type ModuleId } from '@/config/moduleRegistry'
import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'

/**
 * What the dashboard may show and link to.
 *
 * - The figures come from GET /api/reports/dashboard, which requires
 *   reports.view ("View all reports and analytics") and returns every
 *   section to users who hold it. Without reports.view, no request is made.
 * - A figure links to a module only when the module is built (available) and
 *   the user may open it.
 */
export function useDashboardAccess() {
  const { can, meets } = usePermissions()
  const canOpenModule = useCallback(
    (id: ModuleId) => {
      const appModule = getModule(id)
      return appModule.status === 'available' && meets(appModule.requirement)
    },
    [meets],
  )
  return useMemo(() => ({ canViewReports: can(PERMISSIONS.reportsView), canOpenModule }), [can, canOpenModule])
}

/** The module's status, for figures from modules that are not built yet. */
export function isPlannedModule(id: ModuleId): boolean {
  return getModule(id).status === 'planned'
}
