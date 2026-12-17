import { Link, useSearchParams } from 'react-router'
import { History } from 'lucide-react'
import { TablePagination } from '@/components/data-table/TablePagination'
import { EmptyState } from '@/components/feedback/EmptyState'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetConditionBadge, AssetFilterCombobox, AssetStatusBadge, type AssetCondition, type AssetStatus } from '@/features/assets'
import { isApiError } from '@/lib/api/apiError'
import { formatCalendarDate, formatDateTime } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { getLifecycleEventLabel, isDateOnlyLifecycleEvent } from '../../formatting/reportPresentation'
import { useReportData } from '../../hooks/useReportQueries'
import type { AssetLifecycleReport } from '../../types/report.types'
import { ReportDataState, ReportPanel } from '../ReportFigures'
import type { ReportPreviewProps } from './previewSupport'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** One asset's history. The asset is chosen with the asset picker and kept in the URL as `assetId`. */
export function AssetLifecyclePreview({ filters, permissions }: ReportPreviewProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawAssetId = searchParams.get('assetId') ?? ''
  const assetId = UUID.test(rawAssetId) ? rawAssetId : ''
  const canPickAsset = permissions.can(PERMISSIONS.assetsView)
  const query = useReportData<AssetLifecycleReport>(
    `assets/${encodeURIComponent(assetId)}/lifecycle`,
    filters.page > 1 ? { page: String(filters.page) } : {},
    assetId !== '' && canPickAsset,
  )

  const selectAsset = (next: string) =>
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        if (next) params.set('assetId', next)
        else params.delete('assetId')
        params.delete('page')
        return params
      },
      { replace: true },
    )

  if (!canPickAsset) {
    return (
      <EmptyState
        icon={History}
        title="Choosing an asset needs access to the asset register"
        description="Your account cannot list assets, so no asset can be chosen for this report."
        className="rounded-lg border bg-card"
      />
    )
  }

  const linked = permissions.canOpenModule('assets')
  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-4 shadow-card">
        <AssetFilterCombobox value={assetId} onChange={selectAsset} className="sm:w-96" />
      </div>
      {assetId === '' ? (
        <EmptyState
          icon={History}
          title="Choose an asset"
          description="Pick an asset to see its history from registration onwards."
          className="rounded-lg border bg-card"
        />
      ) : query.isError && isApiError(query.error) && query.error.status === 404 ? (
        <EmptyState title="Asset not found" description="The asset in the link does not exist." className="rounded-lg border bg-card" />
      ) : (
        <ReportDataState query={query}>
          {(report) => (
            <ReportPanel
              title={`${report.asset.name} · ${report.asset.assetTag}`}
              description={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {report.asset.categoryName}
                  <AssetStatusBadge status={report.asset.status as AssetStatus} />
                  <AssetConditionBadge condition={report.asset.condition as AssetCondition} />
                  {linked ? (
                    <Link to={RECORD_PATHS.asset(report.asset.id)} className="font-medium text-primary hover:underline">
                      Open the asset
                    </Link>
                  ) : null}
                </span>
              }
            >
              {report.events.length === 0 ? (
                <p className="text-sm text-muted-foreground">No events are recorded for this asset.</p>
              ) : (
                <ol aria-label="Lifecycle events" className="space-y-4 border-l pl-5">
                  {report.events.map((event, index) => (
                    <li key={`${event.sourceType}-${event.sourceId}-${event.eventType}-${index}`} className="relative">
                      <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-card bg-primary" aria-hidden />
                      <p className="text-sm font-medium">{getLifecycleEventLabel(event.eventType)}</p>
                      <p className="text-sm">{event.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {isDateOnlyLifecycleEvent(event.eventType) ? formatCalendarDate(event.eventDate) : formatDateTime(event.eventDate)}
                        {event.actor ? ` · ${event.actor}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
              {report.totalPages > 1 ? (
                <div className="-mx-5 mt-4 -mb-5 border-t">
                  <TablePagination
                    page={report.page}
                    pageSize={report.pageSize}
                    total={report.total}
                    totalPages={report.totalPages}
                    onPageChange={filters.setPage}
                    disabled={query.isFetching}
                  />
                </div>
              ) : null}
            </ReportPanel>
          )}
        </ReportDataState>
      )}
    </div>
  )
}
