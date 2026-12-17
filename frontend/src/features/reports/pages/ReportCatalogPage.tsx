import { ArrowRight, FileSpreadsheet } from 'lucide-react'
import { Link } from 'react-router'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { MODULE_PAGE_PATHS } from '@/config/routePaths'
import { REPORT_CATALOGUE, REPORT_GROUPS, type ReportDefinition } from '../catalogue/reportCatalogue'
import { useReportPermissions } from '../hooks/useReportPermissions'

function ReportCard({ report, mayExport }: { report: ReportDefinition; mayExport: boolean }) {
  const tags = [report.preview ? null : 'Export only', report.export && mayExport ? 'CSV · Excel' : null].filter(Boolean)
  return (
    <li>
      <Link
        to={MODULE_PAGE_PATHS.report(report.id)}
        className="group flex h-full flex-col rounded-lg border bg-card p-4 shadow-card outline-none transition-colors hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="font-medium">{report.title}</span>
          <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
        <span className="mt-1 text-sm text-muted-foreground">{report.description}</span>
        {tags.length > 0 ? (
          <span className="mt-3 flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-full border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
                {tag === 'CSV · Excel' ? <FileSpreadsheet className="size-3" aria-hidden /> : null}
                {tag}
              </span>
            ))}
          </span>
        ) : null}
      </Link>
    </li>
  )
}

/** /reports: every report the backend offers, by area. */
export function ReportCatalogPage() {
  const permissions = useReportPermissions()
  // A report with nothing to show on screen is only useful to those who may export it.
  const visible = REPORT_CATALOGUE.filter((report) => report.preview || permissions.export)
  return (
    <PageContainer width="wide">
      <PageHeader
        title="Reports"
        description={
          permissions.export
            ? 'Figures across the inventory, worked out by the server from the current records. Most reports can also be downloaded as CSV or Excel.'
            : 'Figures across the inventory, worked out by the server from the current records.'
        }
      />
      <div className="space-y-8">
        {REPORT_GROUPS.map((group) => {
          const reports = visible.filter((report) => report.group === group.id)
          if (reports.length === 0) return null
          return (
            <section key={group.id} aria-labelledby={`report-group-${group.id}`} className="space-y-3">
              <div>
                <h2 id={`report-group-${group.id}`} className="text-lg font-semibold">
                  {group.label}
                </h2>
                <p className="text-sm text-muted-foreground">{group.description}</p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {reports.map((report) => (
                  <ReportCard key={report.id} report={report} mayExport={permissions.export} />
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </PageContainer>
  )
}
