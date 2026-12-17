import { FileQuestion, Info } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { getModule } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'
import { getReportDefinition, type ReportDefinition } from '../catalogue/reportCatalogue'
import { ReportExportPanel } from '../components/ReportExportPanel'
import { ReportFilterControls } from '../components/ReportFilterControls'
import { ReportPreview } from '../components/previews/ReportPreview'
import { useReportFilters } from '../hooks/useReportFilters'
import { useReportPermissions } from '../hooks/useReportPermissions'

const NO_FILTERS = [] as const

/** /reports/:reportId: one report's figures, its filters and its export. */
export function ReportPage() {
  const { reportId = '' } = useParams()
  const report = getReportDefinition(reportId)
  return (
    <PageContainer width="wide">
      <div className="space-y-6">
        <BackLink to={ROUTE_PATHS.reports} label="All reports" />
        {report ? (
          <ReportView key={report.id} report={report} />
        ) : (
          <EmptyState
            icon={FileQuestion}
            title="Report not found"
            description="There is no report at this address."
            action={
              <Button asChild variant="outline">
                <Link to={ROUTE_PATHS.reports}>See all reports</Link>
              </Button>
            }
            className="rounded-lg border bg-card"
          />
        )}
      </div>
    </PageContainer>
  )
}

function ReportView({ report }: { report: ReportDefinition }) {
  const permissions = useReportPermissions()
  const allKinds = [...new Set([...(report.preview?.filters ?? []), ...(report.export?.filters ?? [])])]
  const filters = useReportFilters(allKinds, permissions)
  const previewKinds = (report.preview?.filters ?? NO_FILTERS).filter(filters.isAvailable)
  const related = report.relatedModule ? getModule(report.relatedModule) : undefined
  const canOpenRelated = report.relatedModule ? permissions.canOpenModule(report.relatedModule) : false

  return (
    <>
      <PageHeader title={report.title} description={report.description} />

      {previewKinds.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-card sm:flex-row sm:flex-wrap sm:items-center" role="group" aria-label="Report filters">
          <ReportFilterControls kinds={previewKinds} filters={filters} />
          {filters.hasValues(previewKinds) ? (
            <Button variant="ghost" onClick={() => filters.clear(previewKinds)}>
              Clear filters
            </Button>
          ) : null}
        </div>
      ) : null}

      {report.preview ? (
        <ReportPreview report={{ ...report, preview: report.preview }} filters={filters} permissions={permissions} />
      ) : (
        <EmptyState
          title="This report is a download"
          description={
            permissions.export
              ? 'It has no on-screen view: choose any filters and download it below.'
              : 'It has no on-screen view, and your account does not have the export permission.'
          }
          action={
            canOpenRelated && related ? (
              <Button asChild variant="outline">
                <Link to={related.path}>Open {related.label.toLowerCase()}</Link>
              </Button>
            ) : undefined
          }
          className="rounded-lg border bg-card"
        />
      )}

      {report.export && permissions.export ? <ReportExportPanel report={{ ...report, export: report.export }} filters={filters} /> : null}

      {report.notes && report.notes.length > 0 ? (
        <section aria-labelledby="report-notes-heading" className="rounded-lg border bg-muted/40 p-5">
          <h2 id="report-notes-heading" className="flex items-center gap-2 text-sm font-semibold">
            <Info className="size-4 text-muted-foreground" aria-hidden />
            About this report
          </h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {report.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
