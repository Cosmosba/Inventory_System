import { useRef, useState } from 'react'
import { CircleAlert, Download, FileSpreadsheet } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useFileDownload } from '@/hooks/useFileDownload'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { downloadReportExport } from '../api/reportApi'
import type { ReportDefinition, ReportExportDefinition } from '../catalogue/reportCatalogue'
import { describeExportError } from '../formatting/exportErrors'
import { EXPORT_ROW_LIMITS } from '../formatting/reportPresentation'
import type { ReportFilterState } from '../hooks/useReportFilters'
import type { ExportFormat } from '../types/report.types'
import { ReportFilterControls } from './ReportFilterControls'

const FORMAT_LABELS: Record<ExportFormat, string> = { csv: 'CSV', xlsx: 'Excel (.xlsx)' }

interface ReportExportPanelProps {
  report: ReportDefinition & { export: ReportExportDefinition }
  filters: ReportFilterState
}

/**
 * Downloads the report as a file from GET /api/reports/exports/:type. One
 * export at a time, never retried automatically: a failure is shown with the
 * backend's reason and the user decides whether to try again.
 */
export function ReportExportPanel({ report, filters }: ReportExportPanelProps) {
  const download = useFileDownload()
  const inFlight = useRef(false)
  const [pendingFormat, setPendingFormat] = useState<ExportFormat | null>(null)
  const [failure, setFailure] = useState<{ title: string; message: string } | null>(null)

  const previewKinds = report.preview?.filters ?? []
  const exportOnlyKinds = report.export.filters.filter((kind) => !previewKinds.includes(kind) && filters.isAvailable(kind))
  const sharedKinds = report.export.filters.filter((kind) => previewKinds.includes(kind) && filters.isAvailable(kind))
  const hiddenKinds = report.export.filters.filter((kind) => !filters.isAvailable(kind))

  const startExport = (format: ExportFormat) => {
    if (inFlight.current) return
    inFlight.current = true
    setPendingFormat(format)
    setFailure(null)
    const query = filters.valuesFor(report.export.filters.filter(filters.isAvailable))
    download.mutate(
      {
        fetchFile: () => downloadReportExport(report.export.type, format, query),
        fallbackFilename: `${report.export.type}.${format}`,
      },
      {
        onSuccess: (filename) => {
          if (filename) toast.success(`Downloaded ${filename}.`)
          else toast.info('The server sent no file: there was nothing to export.')
        },
        onError: (error) => setFailure(describeExportError(error)),
        onSettled: () => {
          inFlight.current = false
          setPendingFormat(null)
        },
      },
    )
  }

  return (
    <section aria-labelledby="report-export-heading" className="rounded-lg border bg-card p-5 shadow-card">
      <div className="space-y-1">
        <h2 id="report-export-heading" className="flex items-center gap-2 text-base font-semibold">
          <FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden />
          Export
        </h2>
        <p className="text-sm text-muted-foreground">
          {report.export.contents}{' '}
          {sharedKinds.length > 0 ? 'The file uses the filters above' : 'The file covers every record'}
          {exportOnlyKinds.length > 0 ? (sharedKinds.length > 0 ? ' and those below.' : ' unless narrowed below.') : '.'}
        </p>
      </div>

      {exportOnlyKinds.length > 0 ? (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center" role="group" aria-label="Export filters">
          <ReportFilterControls kinds={exportOnlyKinds} filters={filters} />
          {filters.hasValues(exportOnlyKinds) ? (
            <Button variant="ghost" onClick={() => filters.clear(exportOnlyKinds)}>
              Clear export filters
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {(['csv', 'xlsx'] as const).map((format) => (
          <Button
            key={format}
            variant={format === 'csv' ? 'default' : 'outline'}
            onClick={() => startExport(format)}
            disabled={pendingFormat !== null}
            aria-busy={pendingFormat === format || undefined}
          >
            {pendingFormat === format ? <Spinner /> : <Download aria-hidden />}
            {pendingFormat === format ? 'Preparing the file…' : `Download ${FORMAT_LABELS[format]}`}
          </Button>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        CSV files can hold up to {formatCount(EXPORT_ROW_LIMITS.csv)} rows and Excel files up to {formatCount(EXPORT_ROW_LIMITS.xlsx)}. A larger export
        is refused rather than cut short. Dates in the file name and the date filters are in UTC.
      </p>
      {hiddenKinds.length > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Some filters of this export are not offered because your account cannot list the records they choose from.
        </p>
      ) : null}

      {failure ? (
        <Alert variant="destructive" className="mt-4">
          <CircleAlert aria-hidden />
          <AlertTitle>{failure.title}</AlertTitle>
          <AlertDescription>{failure.message}</AlertDescription>
        </Alert>
      ) : null}
    </section>
  )
}
