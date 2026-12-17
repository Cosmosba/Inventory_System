import type { ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import type { ModuleId } from '@/config/moduleRegistry'
import { MODULE_PAGE_PATHS, ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import {
  MAINTENANCE_STATUS_LABELS,
  PURCHASE_STATUS_LABELS,
  formatAmount,
  formatCount,
  formatResolutionTime,
  getStatusLabel,
} from '../formatting/dashboardFormatting'
import { isPlannedModule } from '../hooks/useDashboardAccess'
import { DASHBOARD_PERIOD_LABELS, type DashboardPeriod } from '../rules/dashboardPeriods'
import type { DashboardMetrics } from '../types/dashboard.types'
import { DashboardFigureList } from './DashboardFigureList'
import { DashboardPeriodSelect } from './DashboardPeriodSelect'

interface DashboardOperationsSectionProps {
  metrics: DashboardMetrics
  period: DashboardPeriod
  onPeriodChange: (period: DashboardPeriod) => void
  /** Whether a module's pages may be opened (available and permitted). */
  canOpenModule: (id: ModuleId) => boolean
}

interface FooterLink {
  label: string
  to: string
}

/** Links from a card to its module's pages; nothing when none may be opened. */
function ModuleLinksFooter({ links }: { links: readonly (FooterLink | null)[] }) {
  const shown = links.filter((link): link is FooterLink => link !== null)
  if (shown.length === 0) return null
  return (
    <CardFooter className="flex flex-wrap gap-x-5 gap-y-2">
      {shown.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          {link.label}
          <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      ))}
    </CardFooter>
  )
}

function PlannedModuleNote({ moduleId, label }: { moduleId: ModuleId; label: string }) {
  if (!isPlannedModule(moduleId)) return null
  return (
    <CardFooter>
      <p className="text-xs text-muted-foreground">
        From the reports. The {label} module is not available in this application yet.
      </p>
    </CardFooter>
  )
}

function OperationsCard({ title, description, children, footer }: { title: string; description: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 space-y-5">{children}</CardContent>
      {footer}
    </Card>
  )
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</h4>
}

/**
 * Assignment, maintenance, stock and purchasing figures. "Now" figures are
 * current; "in period" figures follow the selected period (the backend
 * filters assignments by assignment and return date, maintenance by reported
 * date and purchases by purchase date).
 */
export function DashboardOperationsSection({ metrics, period, onPeriodChange, canOpenModule }: DashboardOperationsSectionProps) {
  const { assignments, maintenance, stock, purchases } = metrics
  const periodLabel = DASHBOARD_PERIOD_LABELS[period].toLowerCase()
  const inPeriod = period === 'all' ? 'all time' : periodLabel
  const technicians = [...maintenance.workload.byTechnician].sort((a, b) => b.openCount - a.openCount)
  // The matching report, where its figures can be filtered by any dates and exported.
  const reportLink = (reportId: string, label: string): FooterLink | null =>
    canOpenModule('reports') ? { label, to: MODULE_PAGE_PATHS.report(reportId) } : null

  return (
    <section aria-labelledby="dashboard-operations-heading" className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="dashboard-operations-heading" className="text-base font-semibold">
            Operations
          </h2>
          <p className="text-sm text-muted-foreground">
            Activity figures cover the selected period; figures marked “now” are current.
          </p>
        </div>
        <DashboardPeriodSelect value={period} onChange={onPeriodChange} />
      </div>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <OperationsCard
            title="Assignments"
            description={`Assets assigned and returned (${inPeriod}).`}
            footer={
              <ModuleLinksFooter
                links={[
                  canOpenModule('assignments') ? { label: 'View assignments', to: ROUTE_PATHS.assignments } : null,
                  reportLink('assignments', 'Assignment report'),
                ]}
              />
            }
          >
            <DashboardFigureList
              figures={[
                { label: 'Assigned', value: formatCount(assignments.assignmentsCreated), hint: inPeriod },
                { label: 'Returned', value: formatCount(assignments.assignmentsReturned), hint: inPeriod },
              ]}
            />
          </OperationsCard>

          <OperationsCard
            title="Stock"
            description="Consumable stock now."
            footer={
              isPlannedModule('stock') ? (
                <PlannedModuleNote moduleId="stock" label="Stock" />
              ) : (
                <ModuleLinksFooter
                  links={[
                    ...(canOpenModule('stock')
                      ? [
                          { label: 'Low stock items', to: buildFilteredListPath(ROUTE_PATHS.stock, { lowStock: 'true' }) },
                          { label: 'View stock', to: ROUTE_PATHS.stock },
                        ]
                      : []),
                    reportLink('stock-summary', 'Stock report'),
                  ]}
                />
              )
            }
          >
            <DashboardFigureList
              figures={[
                { label: 'Stock items', value: formatCount(stock.totalItems) },
                { label: 'Units in stock', value: formatCount(stock.totalQuantity) },
                {
                  label: 'Low stock',
                  value: formatCount(stock.lowStockItems),
                  hint: 'At or below their minimum, including out of stock',
                },
                { label: 'Out of stock', value: formatCount(stock.outOfStockItems), hint: 'No units left' },
              ]}
            />
          </OperationsCard>

        </div>
        <div className="flex flex-col gap-4">
          <OperationsCard
            title="Maintenance"
            description="Open work now, and records reported in the period."
            footer={
              isPlannedModule('maintenance') ? (
                <PlannedModuleNote moduleId="maintenance" label="Maintenance" />
              ) : (
                <ModuleLinksFooter
                  links={[
                    ...(canOpenModule('maintenance')
                      ? [
                          {
                            label: 'Reported',
                            to: buildFilteredListPath(ROUTE_PATHS.maintenance, { status: 'REPORTED' }),
                          },
                          {
                            label: 'In progress',
                            to: buildFilteredListPath(ROUTE_PATHS.maintenance, { status: 'IN_PROGRESS' }),
                          },
                          { label: 'View maintenance', to: ROUTE_PATHS.maintenance },
                        ]
                      : []),
                    reportLink('maintenance-summary', 'Maintenance report'),
                  ]}
                />
              )
            }
          >
            <DashboardFigureList
              figures={[
                {
                  label: 'Open now',
                  value: formatCount(maintenance.workload.totalOpen),
                  hint: `${formatCount(maintenance.workload.reportedCount)} reported, ${formatCount(maintenance.workload.inProgressCount)} in progress`,
                },
                { label: 'Reported', value: formatCount(maintenance.total), hint: inPeriod },
                {
                  label: 'Average resolution',
                  value: maintenance.avgResolutionHours === null ? '—' : formatResolutionTime(maintenance.avgResolutionHours),
                  hint: maintenance.avgResolutionHours === null ? 'No resolved records in the period' : 'Resolved records, in whole days',
                },
                {
                  label: 'Repair cost',
                  value: formatAmount(maintenance.totalRepairCost),
                  hint: `${formatCount(maintenance.recordsWithCost)} records with a cost; no currency recorded`,
                },
              ]}
            />
            <div className="space-y-2">
              <SubHeading>Reported in the period, by current status</SubHeading>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {maintenance.byStatus.map((entry) => (
                  <li key={entry.status}>
                    <span className="text-muted-foreground">{getStatusLabel(MAINTENANCE_STATUS_LABELS, entry.status)}</span>{' '}
                    <span className="font-medium tabular-nums">{formatCount(entry.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
            {technicians.length > 0 ? (
              <div className="space-y-2">
                <SubHeading>Open work by technician</SubHeading>
                <ul className="space-y-1 text-sm">
                  {technicians.slice(0, 5).map((entry) => (
                    <li key={entry.technician ?? '__unassigned'} className="flex justify-between gap-3">
                      <span className="truncate">{entry.technician ?? 'Unassigned'}</span>
                      <span className="font-medium tabular-nums">{formatCount(entry.openCount)}</span>
                    </li>
                  ))}
                </ul>
                {technicians.length > 5 ? (
                  <p className="text-xs text-muted-foreground">and {technicians.length - 5} more</p>
                ) : null}
              </div>
            ) : null}
          </OperationsCard>

          <OperationsCard
            title="Purchasing"
            description="Orders awaiting delivery now, and orders dated in the period."
            footer={
              isPlannedModule('purchasing') ? (
                <PlannedModuleNote moduleId="purchasing" label="Purchasing" />
              ) : (
                <ModuleLinksFooter
                  links={[
                    ...(canOpenModule('purchasing')
                      ? [
                          {
                            label: 'Confirmed orders',
                            to: buildFilteredListPath(ROUTE_PATHS.purchasing, { status: 'CONFIRMED' }),
                          },
                          { label: 'View purchases', to: ROUTE_PATHS.purchasing },
                        ]
                      : []),
                    reportLink('purchases-summary', 'Purchase report'),
                  ]}
                />
              )
            }
          >
            <DashboardFigureList
              figures={[
                {
                  label: 'Awaiting delivery',
                  value: formatCount(purchases.outstanding.purchaseCount),
                  hint: 'Confirmed orders with items not yet received',
                },
                {
                  label: 'Units outstanding',
                  value: formatCount(purchases.outstanding.outstandingQuantity),
                  hint: `On ${formatCount(purchases.outstanding.outstandingLineCount)} order lines`,
                },
              ]}
            />
            <div className="space-y-2">
              <SubHeading>Orders in the period, by status</SubHeading>
              <table className="w-full text-sm">
                <caption className="sr-only">Purchase orders dated {inPeriod}, by status</caption>
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th scope="col" className="pb-1 font-normal">Status</th>
                    <th scope="col" className="pb-1 text-right font-normal">Orders</th>
                    <th scope="col" className="pb-1 text-right font-normal">Total amount</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.byStatus.map((entry) => (
                    <tr key={entry.status} className="border-t">
                      <th scope="row" className="py-1.5 text-left font-normal">
                        {getStatusLabel(PURCHASE_STATUS_LABELS, entry.status)}
                      </th>
                      <td className="py-1.5 text-right tabular-nums">{formatCount(entry.count)}</td>
                      <td className="py-1.5 text-right tabular-nums">{formatAmount(entry.totalValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-xs text-muted-foreground">Amounts are shown without a currency; none is recorded.</p>
            </div>
          </OperationsCard>
        </div>
      </div>
    </section>
  )
}
