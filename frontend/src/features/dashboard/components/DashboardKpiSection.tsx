import { ArrowLeftRight, Coins, Monitor, ShieldAlert } from 'lucide-react'
import { ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { formatAmount, formatCount } from '../formatting/dashboardFormatting'
import type { DashboardMetrics } from '../types/dashboard.types'
import { DashboardKpiTile } from './DashboardKpiTile'

interface DashboardKpiSectionProps {
  metrics: DashboardMetrics
  canOpenAssets: boolean
  canOpenAssignments: boolean
}

/** The headline figures, all current (none depends on the period). */
export function DashboardKpiSection({ metrics, canOpenAssets, canOpenAssignments }: DashboardKpiSectionProps) {
  const { assets, assignments } = metrics
  const retiredOrDisposed = assets.byStatus
    .filter((entry) => entry.status === 'RETIRED' || entry.status === 'DISPOSED')
    .reduce((sum, entry) => sum + entry.count, 0)
  const { value } = assets
  return (
    <section aria-labelledby="dashboard-kpi-heading">
      <h2 id="dashboard-kpi-heading" className="sr-only">
        Key figures
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardKpiTile
          label="Registered assets"
          value={formatCount(assets.total)}
          description={`Including ${formatCount(retiredOrDisposed)} retired or disposed`}
          icon={Monitor}
          to={canOpenAssets ? ROUTE_PATHS.assets : undefined}
        />
        <DashboardKpiTile
          label="Active assignments"
          value={formatCount(assignments.openAssignments)}
          description="Assets with an employee now"
          icon={ArrowLeftRight}
          to={canOpenAssignments ? buildFilteredListPath(ROUTE_PATHS.assignments, { state: 'open' }) : undefined}
        />
        <DashboardKpiTile
          label="Warranties ending soon"
          value={formatCount(assets.expiringWarranties.count)}
          description={`Ending within ${formatCount(assets.expiringWarranties.windowDays)} days`}
          icon={ShieldAlert}
        />
        <DashboardKpiTile
          label="Recorded purchase value"
          value={value.coveredAssets > 0 ? formatAmount(value.totalValue) : '—'}
          description={
            value.coveredAssets > 0
              ? `Purchase cost recorded for ${formatCount(value.coveredAssets)} of ${formatCount(value.totalAssets)} assets; not the full inventory value`
              : 'No asset has a recorded purchase cost'
          }
          icon={Coins}
        />
      </ul>
    </section>
  )
}
