import { useMemo } from 'react'
import { RotateCw } from 'lucide-react'
import { ErrorState } from '@/components/feedback/ErrorState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { getAccessibleModuleSections } from '@/config/moduleRegistry'
import { useCurrentUserSession, usePermissions } from '@/features/auth'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { cn } from '@/lib/utilities/classNames'
import { AccountSummaryCard } from '../components/AccountSummaryCard'
import { DashboardAssetSection } from '../components/DashboardAssetSection'
import { DashboardKpiSection } from '../components/DashboardKpiSection'
import { DashboardMetricsSkeleton } from '../components/DashboardMetricsSkeleton'
import { DashboardOperationsSection } from '../components/DashboardOperationsSection'
import { DashboardQuickActions } from '../components/DashboardQuickActions'
import { ModuleDirectory } from '../components/ModuleDirectory'
import { useDashboardAccess } from '../hooks/useDashboardAccess'
import { useDashboardMetrics } from '../hooks/useDashboardMetrics'
import { useDashboardPeriod } from '../hooks/useDashboardPeriod'

/**
 * Landing page after sign-in. Users who may view reports see the inventory
 * figures (GET /api/reports/dashboard); every user sees the shortcuts their
 * permissions allow. Users without reports.view see their account and the
 * modules they can open instead, and no report request is made.
 */
export function DashboardPage() {
  const { data: session } = useCurrentUserSession()
  const { canViewReports, canOpenModule } = useDashboardAccess()
  const { period, range, setPeriod } = useDashboardPeriod()
  const query = useDashboardMetrics(range, canViewReports)
  const metrics = query.data

  if (!session) return null

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Dashboard"
        description={
          canViewReports && metrics
            ? `Welcome, ${session.user.username}. Figures as of ${formatDateTime(metrics.generatedAt)}.`
            : `Welcome, ${session.user.username}.`
        }
        actions={
          canViewReports && metrics ? (
            <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RotateCw className={cn(query.isFetching && 'animate-spin')} aria-hidden />
              Refresh
            </Button>
          ) : null
        }
      />
      <DashboardQuickActions />
      {!canViewReports ? (
        <WithoutReportsAccess />
      ) : query.isPending ? (
        <DashboardMetricsSkeleton />
      ) : query.isError && !metrics ? (
        <div className="rounded-xl border bg-card shadow-card">
          <ErrorState
            title="The inventory figures could not be loaded"
            message={
              isApiError(query.error) && query.error.isForbidden
                ? 'Your account is not allowed to view reports. Contact an administrator if you need the inventory figures.'
                : getErrorMessage(query.error)
            }
            onRetry={isApiError(query.error) && query.error.isForbidden ? undefined : () => void query.refetch()}
            isRetrying={query.isFetching}
          />
        </div>
      ) : metrics ? (
        <div className={cn('space-y-8 transition-opacity', query.isPlaceholderData && 'opacity-60')}>
          {query.isError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
              The figures could not be refreshed: {getErrorMessage(query.error)} The figures shown are from{' '}
              {formatDateTime(metrics.generatedAt)}.
            </p>
          ) : null}
          <DashboardKpiSection
            metrics={metrics}
            canOpenAssets={canOpenModule('assets')}
            canOpenAssignments={canOpenModule('assignments')}
          />
          <DashboardAssetSection assets={metrics.assets} canOpenAssets={canOpenModule('assets')} canOpenReports={canOpenModule('reports')} />
          <DashboardOperationsSection
            metrics={metrics}
            period={period}
            onPeriodChange={setPeriod}
            canOpenModule={canOpenModule}
          />
        </div>
      ) : null}
    </PageContainer>
  )
}

/** Without reports.view: the account and the modules the user can open. */
function WithoutReportsAccess() {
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
    <>
      <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        Inventory figures are shown to users who may view reports. Your account does not have that permission.
      </p>
      <AccountSummaryCard session={session} accessibleModuleCount={moduleCount} />
      {moduleSections.length > 0 ? (
        <ModuleDirectory sections={moduleSections} />
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground shadow-card">
          Your account does not have access to any modules yet. Contact a system administrator.
        </p>
      )}
    </>
  )
}
