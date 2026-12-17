import { Link } from 'react-router'
import { PaginatedDataTable } from '@/components/data-table/PaginatedDataTable'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { EmptyState } from '@/components/feedback/EmptyState'
import { buildFilteredListPath, RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { MAINTENANCE_STATUS_PRESENTATION } from '@/features/maintenance'
import { PURCHASE_STATUS_PRESENTATION } from '@/features/purchasing'
import { STOCK_MOVEMENT_TYPE_PRESENTATION } from '@/features/stock'
import type { PaginatedResult } from '@/lib/api/apiResponse.types'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import { formatResolutionHours } from '../../formatting/reportPresentation'
import { useReportData } from '../../hooks/useReportQueries'
import type {
  AssignmentSummaryReport,
  MaintenanceSummaryReport,
  MaintenanceWorkloadReport,
  OutstandingPurchase,
  PurchaseSummaryReport,
  StockMovementSummaryReport,
  StockSummaryReport,
  VendorPurchaseActivityItem,
} from '../../types/report.types'
import { ReportBreakdownList, ReportDataState, ReportFigureGrid, ReportPanel } from '../ReportFigures'
import { labelOf, previewQuery, type ReportPreviewProps } from './previewSupport'

/** "1 Jan 2026 – 31 Jan 2026", "From 1 Jan 2026", or "All time". */
function describePeriod(props: ReportPreviewProps): string {
  const from = props.filters.value('dateFrom')
  const to = props.filters.value('dateTo')
  if (from && to) return `${formatCalendarDate(from)} – ${formatCalendarDate(to)}`
  if (from) return `From ${formatCalendarDate(from)}`
  if (to) return `Up to ${formatCalendarDate(to)}`
  return 'All time'
}

export function AssignmentSummaryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: AssignmentSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('assignments')
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <ReportPanel title={`Assignment activity · ${describePeriod(props)}`}>
          <ReportFigureGrid
            figures={[
              { label: 'Assets assigned', value: formatCount(summary.assignmentsCreated) },
              { label: 'Assets returned', value: formatCount(summary.assignmentsReturned) },
              { label: 'Total activity', value: formatCount(summary.totalActivity), hint: 'Assignments plus returns' },
              {
                label: 'Open now',
                value: linked ? (
                  <Link to={buildFilteredListPath(ROUTE_PATHS.assignments, { state: 'open' })} className="hover:text-primary hover:underline">
                    {formatCount(summary.openAssignments)}
                  </Link>
                ) : (
                  formatCount(summary.openAssignments)
                ),
                hint: 'All time, not limited to the period',
              },
            ]}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function MaintenanceSummaryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: MaintenanceSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('maintenance')
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <>
          <ReportPanel title={`Maintenance reported · ${describePeriod(props)}`}>
            <ReportFigureGrid
              figures={[
                { label: 'Records', value: formatCount(summary.total) },
                {
                  label: 'Repair cost recorded',
                  value: formatAmount(summary.totalRepairCost),
                  hint: `${formatCount(summary.recordsWithCost)} ${summary.recordsWithCost === 1 ? 'record has' : 'records have'} a cost`,
                },
                {
                  label: 'Average time to resolve',
                  value: formatResolutionHours(summary.avgResolutionHours) ?? '—',
                  hint: summary.avgResolutionHours === null ? 'No record resolved in the period' : 'Whole calendar days',
                },
              ]}
            />
          </ReportPanel>
          <ReportPanel title="By status">
            <ReportBreakdownList
              label="Maintenance records by status"
              total={summary.total}
              rows={summary.byStatus.map((entry) => ({
                id: entry.status,
                label: labelOf(MAINTENANCE_STATUS_PRESENTATION, entry.status),
                count: entry.count,
                to: linked ? buildFilteredListPath(ROUTE_PATHS.maintenance, { status: entry.status }) : undefined,
              }))}
            />
          </ReportPanel>
        </>
      )}
    </ReportDataState>
  )
}

export function MaintenanceWorkloadPreview(props: ReportPreviewProps) {
  const query = useReportData<{ workload: MaintenanceWorkloadReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('maintenance')
  const listPath = (status: string) => (linked ? buildFilteredListPath(ROUTE_PATHS.maintenance, { status }) : undefined)
  return (
    <ReportDataState query={query}>
      {({ workload }) => (
        <>
          <ReportPanel title="Open maintenance">
            <ReportBreakdownList
              label="Open maintenance by status"
              rows={[
                { id: 'REPORTED', label: labelOf(MAINTENANCE_STATUS_PRESENTATION, 'REPORTED'), count: workload.reportedCount, to: listPath('REPORTED') },
                { id: 'IN_PROGRESS', label: labelOf(MAINTENANCE_STATUS_PRESENTATION, 'IN_PROGRESS'), count: workload.inProgressCount, to: listPath('IN_PROGRESS') },
              ]}
              total={workload.totalOpen}
            />
            <p className="mt-4 text-sm text-muted-foreground">{formatCount(workload.totalOpen)} open in total.</p>
          </ReportPanel>
          <ReportPanel title="Open records per technician" description="Technicians are recorded as free text, so the same person written two ways is counted twice.">
            <ReportBreakdownList
              label="Open maintenance by technician"
              total={workload.totalOpen}
              rows={workload.byTechnician.map((entry) => ({
                id: entry.technician ?? '__none',
                label: entry.technician ?? 'No technician',
                count: entry.openCount,
              }))}
            />
          </ReportPanel>
        </>
      )}
    </ReportDataState>
  )
}

export function StockSummaryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: StockSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('stock')
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <ReportPanel title="Stock levels">
          <ReportFigureGrid
            figures={[
              { label: 'Stock items', value: formatCount(summary.totalItems) },
              { label: 'Total quantity', value: formatCount(summary.totalQuantity), hint: 'All items added together, whatever their unit' },
              {
                label: 'Low stock',
                value: linked ? (
                  <Link to={buildFilteredListPath(ROUTE_PATHS.stock, { lowStock: 'true' })} className="hover:text-primary hover:underline">
                    {formatCount(summary.lowStockItems)}
                  </Link>
                ) : (
                  formatCount(summary.lowStockItems)
                ),
                hint: 'At or below the minimum quantity',
              },
              { label: 'Out of stock', value: formatCount(summary.outOfStockItems) },
            ]}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function StockMovementsPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: StockMovementSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <ReportPanel
          title={`Quantities moved · ${describePeriod(props)}`}
          description="Each figure adds up the quantities of every movement of that type, across all items and units."
        >
          <ReportBreakdownList
            label="Stock movements by type"
            rows={summary.byType.map((entry) => ({
              id: entry.movementType,
              label: labelOf(STOCK_MOVEMENT_TYPE_PRESENTATION, entry.movementType),
              count: entry.totalQuantity,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function PurchaseSummaryPreview(props: ReportPreviewProps) {
  const query = useReportData<{ summary: PurchaseSummaryReport }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('purchasing')
  return (
    <ReportDataState query={query}>
      {({ summary }) => (
        <ReportPanel title={`Purchase orders · ${describePeriod(props)}`}>
          <ReportBreakdownList
            label="Purchase orders by status"
            rows={summary.byStatus.map((entry) => ({
              id: entry.status,
              label: labelOf(PURCHASE_STATUS_PRESENTATION, entry.status),
              count: entry.count,
              detail: formatAmount(entry.totalValue),
              to: linked ? buildFilteredListPath(ROUTE_PATHS.purchasing, { status: entry.status }) : undefined,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function PurchasesByVendorPreview(props: ReportPreviewProps) {
  const query = useReportData<{ items: VendorPurchaseActivityItem[] }>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('purchasing')
  return (
    <ReportDataState query={query}>
      {({ items }) => (
        <ReportPanel title={`Orders per vendor · ${describePeriod(props)}`} description="The figure after each count is the orders’ total value.">
          <ReportBreakdownList
            label="Purchase orders by vendor"
            rows={items.map((item) => ({
              id: item.vendorId,
              label: item.vendorName,
              count: item.purchaseCount,
              detail: formatAmount(item.totalValue),
              to: linked ? buildFilteredListPath(ROUTE_PATHS.purchasing, { vendorId: item.vendorId }) : undefined,
            }))}
          />
        </ReportPanel>
      )}
    </ReportDataState>
  )
}

export function OutstandingPurchasesPreview(props: ReportPreviewProps) {
  const query = useReportData<PaginatedResult<OutstandingPurchase>>(props.report.preview.endpoint, previewQuery(props))
  const linked = props.permissions.canOpenModule('purchasing')
  const columns: DataTableColumn<OutstandingPurchase>[] = [
    {
      id: 'reference',
      header: 'Order',
      cell: (purchase) =>
        linked ? (
          <Link to={RECORD_PATHS.purchase(purchase.purchaseId)} className="font-medium hover:text-primary hover:underline">
            {purchase.referenceNumber}
          </Link>
        ) : (
          <span className="font-medium">{purchase.referenceNumber}</span>
        ),
    },
    { id: 'vendor', header: 'Vendor', cell: (purchase) => purchase.vendorName },
    { id: 'date', header: 'Purchase date', cell: (purchase) => formatCalendarDate(purchase.purchaseDate), className: 'hidden md:table-cell' },
    {
      id: 'items',
      header: 'Still to receive',
      cell: (purchase) => (
        <ul className="space-y-0.5 text-sm">
          {purchase.outstandingItems.map((item) => (
            <li key={item.purchaseItemId}>
              <span className="tabular-nums font-medium">{formatCount(item.quantityOutstanding)}</span> of {formatCount(item.quantity)} ·{' '}
              {item.description}
            </li>
          ))}
        </ul>
      ),
    },
  ]
  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(purchase) => purchase.purchaseId}
      caption="Purchase orders with items still to receive"
      emptyState={<EmptyState title="Nothing outstanding" description="Every confirmed purchase order has been received in full." />}
      onPageChange={props.filters.setPage}
    />
  )
}
