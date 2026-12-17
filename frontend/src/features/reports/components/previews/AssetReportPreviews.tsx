import { Link } from 'react-router'
import { PaginatedDataTable } from '@/components/data-table/PaginatedDataTable'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { EmptyState } from '@/components/feedback/EmptyState'
import { buildFilteredListPath, RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { AssetConditionBadge, AssetStatusBadge, ASSET_CONDITION_PRESENTATION, ASSET_STATUS_PRESENTATION, type AssetCondition, type AssetStatus } from '@/features/assets'
import type { PaginatedResult } from '@/lib/api/apiResponse.types'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import { DEFAULT_WARRANTY_DAYS } from '../../catalogue/reportFilters'
import { useReportData } from '../../hooks/useReportQueries'
import type {
  AssetSummaryReport,
  AssetsByCategoryItem,
  AssetsByDepartmentItem,
  AssetsByLocationItem,
  AssetValueReport,
  ExpiringWarrantyAsset,
} from '../../types/report.types'
import { ReportBreakdownList, ReportDataState, ReportFigureGrid, ReportPanel } from '../ReportFigures'
import { labelOf, previewQuery, type ReportPreviewProps } from './previewSupport'

function assetListPath(filters: Record<string, string>): string {
  return buildFilteredListPath(ROUTE_PATHS.assets, filters)
}

export function AssetSummaryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: AssetSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assets')
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <>
          <ReportPanel title="Registered assets">
            <ReportFigureGrid figures={[{ label: 'Total assets', value: formatCount(summary.total) }]} />
          </ReportPanel>
          <div className="grid gap-6 lg:grid-cols-2">
            <ReportPanel title="By status">
              <ReportBreakdownList
                label="Assets by status"
                total={summary.total}
                rows={summary.byStatus.map((entry) => ({
                  id: entry.status,
                  label: labelOf(ASSET_STATUS_PRESENTATION, entry.status),
                  count: entry.count,
                  to: linked ? assetListPath({ status: entry.status }) : undefined,
                }))}
              />
            </ReportPanel>
            <ReportPanel title="By condition">
              <ReportBreakdownList
                label="Assets by condition"
                total={summary.total}
                rows={summary.byCondition.map((entry) => ({
                  id: entry.condition,
                  label: labelOf(ASSET_CONDITION_PRESENTATION, entry.condition),
                  count: entry.count,
                }))}
              />
            </ReportPanel>
          </div>
        </>
      )}
    </ReportDataState>
  )
}

export function AssetsByCategoryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ items: AssetsByCategoryItem[] }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assets')
  return (
    <ReportDataState query={query}>
      {({ items }) => (
        <ReportPanel title="Assets per category">
          <ReportBreakdownList
            label="Assets by category"
            rows={items.map((item) => ({
              id: item.categoryId,
              label: item.categoryName,
              count: item.count,
              to: linked ? assetListPath({ categoryId: item.categoryId }) : undefined,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function AssetsByDepartmentPreview(props: ReportPreviewProps) {
  const query = useReportData<{ items: AssetsByDepartmentItem[] }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assets')
  return (
    <ReportDataState query={query}>
      {({ items }) => (
        <ReportPanel title="Assets per department" description="Assets with no department are counted on their own row.">
          <ReportBreakdownList
            label="Assets by department"
            rows={items.map((item) => ({
              id: item.departmentId ?? '__none',
              label: item.departmentName ?? 'No department',
              count: item.count,
              to: linked && item.departmentId !== null ? assetListPath({ departmentId: item.departmentId }) : undefined,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function AssetsByLocationPreview(props: ReportPreviewProps) {
  const query = useReportData<{ items: AssetsByLocationItem[] }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assets')
  return (
    <ReportDataState query={query}>
      {({ items }) => (
        <ReportPanel title="Assets per location" description="Assets with no location are counted on their own row.">
          <ReportBreakdownList
            label="Assets by location"
            rows={items.map((item) => ({
              id: item.locationId ?? '__none',
              label: item.locationName ?? 'No location',
              count: item.count,
              to: linked && item.locationId !== null ? assetListPath({ locationId: item.locationId }) : undefined,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function AssetValuePreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: AssetValueReport }>(props.report.preview.endpoint, previewQuery(props))
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <ReportPanel title="Recorded purchase cost" description={summary.note}>
          <ReportFigureGrid
            figures={[
              { label: 'Total recorded cost', value: formatAmount(summary.totalValue) },
              { label: 'Assets with a cost', value: formatCount(summary.coveredAssets) },
              { label: 'Assets without a cost', value: formatCount(summary.uncoveredAssets) },
              { label: 'All assets', value: formatCount(summary.totalAssets) },
            ]}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function ExpiringWarrantiesPreview(props: ReportPreviewProps) {
  const query = useReportData<PaginatedResult<ExpiringWarrantyAsset>>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assets')
  const days = props.filters.value('days') || String(DEFAULT_WARRANTY_DAYS)
  const columns: DataTableColumn<ExpiringWarrantyAsset>[] = [
    {
      id: 'asset',
      header: 'Asset',
      cell: (asset) => (
        <div className="min-w-0">
          {linked ? (
            <Link to={RECORD_PATHS.asset(asset.id)} className="font-medium hover:text-primary hover:underline">
              {asset.name}
            </Link>
          ) : (
            <span className="font-medium">{asset.name}</span>
          )}
          <p className="font-mono text-xs text-muted-foreground">{asset.assetTag}</p>
        </div>
      ),
    },
    { id: 'expires', header: 'Warranty ends', cell: (asset) => formatCalendarDate(asset.warrantyExpiryDate) },
    { id: 'category', header: 'Category', cell: (asset) => asset.categoryName, className: 'hidden md:table-cell' },
    { id: 'location', header: 'Location', cell: (asset) => asset.currentLocationName ?? '—', className: 'hidden lg:table-cell' },
    { id: 'status', header: 'Status', cell: (asset) => <AssetStatusBadge status={asset.status as AssetStatus} /> },
    {
      id: 'condition',
      header: 'Condition',
      cell: (asset) => <AssetConditionBadge condition={asset.condition as AssetCondition} />,
      className: 'hidden sm:table-cell',
    },
  ]
  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(asset) => asset.id}
      caption={`Assets whose warranty ends within ${days} days`}
      emptyState={<EmptyState title="No warranties end in this window" description={`No asset’s warranty ends within the next ${days} days.`} />}
      onPageChange={props.filters.setPage}
    />
  )
}
