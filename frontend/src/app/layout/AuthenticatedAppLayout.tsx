import { useMemo } from 'react'
import { Outlet } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import type { NavigationSection } from '@/components/layout/layout.types'
import { getAccessibleModuleSections } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'
import { UserAccountMenu, useCurrentUserSession, usePermissions } from '@/features/auth'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { useRouteMetadata } from '../router/routeMetadata'

/**
 * Connects the generic AppShell to the signed-in user: navigation filtered by
 * permissions, the account menu, and breadcrumbs/tab title from the current
 * route. Rendered only inside RequireAuthenticatedSession.
 */
export function AuthenticatedAppLayout() {
  const { data: session } = useCurrentUserSession()
  const { permissions } = usePermissions()
  const { title, breadcrumbs } = useRouteMetadata()
  useDocumentTitle(title)

  const navigationSections = useMemo<NavigationSection[]>(
    () =>
      getAccessibleModuleSections(permissions).map((section) => ({
        id: section.id,
        label: section.label,
        items: section.modules.map((entry) => ({
          id: entry.id,
          label: entry.label,
          path: entry.path,
          icon: entry.icon,
          isPlanned: entry.status === 'planned',
        })),
      })),
    [permissions],
  )

  // The guard renders this layout only with a session; this keeps types honest.
  if (!session) return null

  return (
    <AppShell
      navigationSections={navigationSections}
      homePath={ROUTE_PATHS.dashboard}
      breadcrumbs={breadcrumbs}
      accountMenu={<UserAccountMenu session={session} />}
    >
      <Outlet />
    </AppShell>
  )
}
