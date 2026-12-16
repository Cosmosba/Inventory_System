import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { ASSET_CONDITIONS, ASSET_STATUSES, getAssetConditionLabel, getAssetStatusLabel } from '@/features/assets'
import type { DashboardMetrics } from '../types/dashboard.types'
import { DashboardDistributionList, type DistributionRow } from './DashboardDistributionList'

interface DashboardAssetSectionProps {
  assets: DashboardMetrics['assets']
  /** Rows link to the filtered asset register (needs assets.view). */
  canOpenAssets: boolean
}

function assetListPath(filters: Record<string, string>): string {
  return buildFilteredListPath(ROUTE_PATHS.assets, filters)
}

/** Order rows by a known value list; unknown values (if any) follow as sent. */
function inOrder<T extends string>(order: readonly T[], value: string): number {
  const index = (order as readonly string[]).indexOf(value)
  return index === -1 ? order.length : index
}

function DistributionCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

/** How the registered assets split by status, condition, category and department. */
export function DashboardAssetSection({ assets, canOpenAssets }: DashboardAssetSectionProps) {
  const { total } = assets
  const shareNote = 'Bars show each share of all registered assets.'

  const statusRows: DistributionRow[] = [...assets.byStatus]
    .sort((a, b) => inOrder(ASSET_STATUSES, a.status) - inOrder(ASSET_STATUSES, b.status))
    .map((entry) => ({
      id: entry.status,
      label: isKnown(ASSET_STATUSES, entry.status) ? getAssetStatusLabel(entry.status) : entry.status,
      count: entry.count,
      to: canOpenAssets ? assetListPath({ status: entry.status }) : undefined,
    }))
  // The asset register has no condition filter, so condition rows are not linked.
  const conditionRows: DistributionRow[] = [...assets.byCondition]
    .sort((a, b) => inOrder(ASSET_CONDITIONS, a.condition) - inOrder(ASSET_CONDITIONS, b.condition))
    .map((entry) => ({
      id: entry.condition,
      label: isKnown(ASSET_CONDITIONS, entry.condition) ? getAssetConditionLabel(entry.condition) : entry.condition,
      count: entry.count,
    }))
  const categoryRows: DistributionRow[] = assets.byCategory.map((entry) => ({
    id: entry.categoryId,
    label: entry.categoryName,
    count: entry.count,
    to: canOpenAssets ? assetListPath({ categoryId: entry.categoryId }) : undefined,
  }))
  // The register cannot filter for "no department", so that row is not linked.
  const departmentRows: DistributionRow[] = assets.byDepartment.map((entry) => ({
    id: entry.departmentId ?? '__none',
    label: entry.departmentId === null ? 'No department' : (entry.departmentName ?? entry.departmentId),
    count: entry.count,
    to: canOpenAssets && entry.departmentId !== null ? assetListPath({ departmentId: entry.departmentId }) : undefined,
  }))

  return (
    <section aria-labelledby="dashboard-assets-heading" className="space-y-3">
      <h2 id="dashboard-assets-heading" className="text-base font-semibold">
        Asset inventory
      </h2>
      {total === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-card">
          No assets are registered yet, so there is no breakdown to show.
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <DistributionCard title="By status" description={`Where each asset is in its lifecycle. ${shareNote}`}>
            <DashboardDistributionList label="Assets by status" rows={statusRows} total={total} />
          </DistributionCard>
          <DistributionCard title="By condition" description={`The recorded physical condition. ${shareNote}`}>
            <DashboardDistributionList label="Assets by condition" rows={conditionRows} total={total} />
          </DistributionCard>
          <DistributionCard title="By category" description={`Largest categories first. ${shareNote}`}>
            <DashboardDistributionList
              label="Assets by category"
              rows={categoryRows}
              total={total}
              maxRows={7}
              otherLabel={(folded) => `${folded} other categories`}
            />
          </DistributionCard>
          <DistributionCard
            title="By department"
            description={`The department currently holding each asset. ${shareNote}`}
          >
            <DashboardDistributionList
              label="Assets by department"
              rows={departmentRows}
              total={total}
              maxRows={7}
              otherLabel={(folded) => `${folded} other departments`}
            />
          </DistributionCard>
        </div>
      )}
    </section>
  )
}

function isKnown<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value)
}
