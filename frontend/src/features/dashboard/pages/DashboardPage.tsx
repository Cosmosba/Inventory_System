import { useMemo } from 'react'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { getAccessibleModuleSections } from '@/config/moduleRegistry'
import { useCurrentUserSession, usePermissions } from '@/features/auth'
import { AccountSummaryCard } from '../components/AccountSummaryCard'
import { ModuleDirectory } from '../components/ModuleDirectory'

/**
 * Landing page after sign-in. In this release it shows the user's account and
 * the modules they can use. Inventory metrics and charts (from
 * GET /api/reports/dashboard) are added in a later stage.
 */
export function DashboardPage() {
  const { data: session } = useCurrentUserSession()
  const { permissions } = usePermissions()

  const moduleSections = useMemo(
    () =>
      getAccessibleModuleSections(permissions)
        .map((section) => ({ ...section, modules: section.modules.filter((entry) => entry.id !== 'dashboard') }))
        .filter((section) => section.modules.length > 0),
    [permissions],
  )
  const moduleCount = moduleSections.reduce((count, section) => count + section.modules.length, 0)

  if (!session) return null

  return (
    <PageContainer>
      <PageHeader title="Dashboard" description={`Welcome, ${session.user.username}.`} />
      <AccountSummaryCard session={session} accessibleModuleCount={moduleCount} />
      {moduleSections.length > 0 ? (
        <ModuleDirectory sections={moduleSections} />
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground shadow-card">
          Your account does not have access to any modules yet. Contact a system administrator.
        </p>
      )}
    </PageContainer>
  )
}
