import { Outlet } from 'react-router'
import { getModule, type ModuleId } from '@/config/moduleRegistry'
import { usePermissions } from '@/features/auth'
import { AccessDeniedPage } from '../../pages/AccessDeniedPage'

/**
 * Shows a module's routes only to users whose permissions meet the module's
 * requirement (see src/config/moduleRegistry.ts); others see "Access denied".
 * This only shapes the UI: the backend enforces the same permission on every
 * request.
 */
export function RequireModuleAccess({ moduleId }: { moduleId: ModuleId }) {
  const { meets } = usePermissions()
  const appModule = getModule(moduleId)

  if (!meets(appModule.requirement)) {
    return <AccessDeniedPage moduleLabel={appModule.label} />
  }

  return <Outlet />
}
