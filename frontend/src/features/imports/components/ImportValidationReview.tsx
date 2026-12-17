import { useMemo, useState } from 'react'
import { CircleAlert, CircleCheck, Eye, TriangleAlert } from 'lucide-react'
import { DataTable, type DataTableColumn } from '@/components/data-table/DataTable'
import { TablePagination } from '@/components/data-table/TablePagination'
import { EmptyState } from '@/components/feedback/EmptyState'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { getImportCategoryLabel } from '../formatting/importPresentation'
import type { ImportRowValidation, ImportValidationResult } from '../types/import.types'
import type { ImportRowSelection } from './ImportRowDetailsDialog'
import { ImportIssueList } from './ImportRowParts'
import { ImportValidationBadge } from './ImportStatusBadges'

const ROW_FILTERS = {
  all: 'All rows',
  errors: 'Rows with errors',
  warnings: 'Rows with warnings',
  clean: 'Rows without issues',
} as const
type RowFilter = keyof typeof ROW_FILTERS
const PAGE_SIZE = 25

function hasWarnings(row: ImportRowValidation): boolean {
  return row.issues.some((issue) => issue.severity === 'WARNING')
}

function matches(row: ImportRowValidation, filter: RowFilter): boolean {
  if (filter === 'errors') return row.status === 'INVALID'
  if (filter === 'warnings') return hasWarnings(row)
  if (filter === 'clean') return row.issues.length === 0
  return true
}

function SummaryFigure({ label, value, tone }: { label: string; value: number; tone?: 'error' | 'warning' | 'ok' }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd
        className={
          tone === 'error' && value > 0
            ? 'mt-1 text-2xl font-semibold text-destructive tabular-nums'
            : tone === 'warning' && value > 0
              ? 'mt-1 text-2xl font-semibold text-amber-700 tabular-nums'
              : 'mt-1 text-2xl font-semibold tabular-nums'
        }
      >
        {formatCount(value)}
      </dd>
    </div>
  )
}

interface ImportValidationReviewProps {
  validation: ImportValidationResult
  onOpenRow: (selection: ImportRowSelection) => void
}

/**
 * The backend's validation of a batch: its counts and verdict, column
 * problems, and every row's issues. The response holds every row, so rows
 * are filtered and paged here; nothing is recalculated.
 */
export function ImportValidationReview({ validation, onOpenRow }: ImportValidationReviewProps) {
  const { preview, validatedAt } = validation
  const [filter, setFilter] = useState<RowFilter>(preview.invalidRows > 0 ? 'errors' : 'all')
  const [page, setPage] = useState(1)
  const rows = useMemo(() => preview.rows.filter((row) => matches(row, filter)), [preview.rows, filter])
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const headerErrors = preview.headerIssues.filter((issue) => issue.severity === 'ERROR')
  const headerWarnings = preview.headerIssues.filter((issue) => issue.severity === 'WARNING')

  const columns = useMemo<DataTableColumn<ImportRowValidation>[]>(
    () => [
      { id: 'row', header: 'Row', className: 'w-16', cell: (row) => <span className="font-medium tabular-nums">{row.rowNumber}</span> },
      {
        id: 'status',
        header: 'Validation',
        cell: (row) => <ImportValidationBadge status={row.status} hasWarnings={hasWarnings(row)} />,
      },
      {
        id: 'issues',
        header: 'Issues',
        className: 'hidden sm:table-cell',
        cell: (row) =>
          row.issues.length > 0 ? (
            <ImportIssueList issues={row.issues} limit={3} className="max-w-xl" />
          ) : (
            <span className="text-muted-foreground">None</span>
          ),
      },
      {
        id: 'open',
        header: <span className="sr-only">Open</span>,
        className: 'w-12 text-right',
        cell: (row) => (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`View row ${row.rowNumber}`}
            onClick={() => onOpenRow({ rowId: row.rowId, rowNumber: row.rowNumber, issues: row.issues })}
          >
            <Eye aria-hidden />
          </Button>
        ),
      },
    ],
    [onOpenRow],
  )

  return (
    <section aria-labelledby="validation-heading" className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 id="validation-heading" className="text-lg font-semibold">
          Validation results
        </h2>
        <p className="text-sm text-muted-foreground">Checked {formatDateTime(validatedAt)}</p>
      </div>

      {preview.status === 'HEADER_ERROR' ? (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
          <CircleAlert aria-hidden />
          <AlertTitle>The workbook’s columns do not match the {getImportCategoryLabel(preview.entityType).toLowerCase()} template</AlertTitle>
          <AlertDescription>
            <p>{preview.blockedReason}</p>
            <ImportIssueList issues={headerErrors} className="mt-2" />
          </AlertDescription>
        </Alert>
      ) : preview.canProceed ? (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
          <CircleCheck aria-hidden />
          <AlertTitle>Every row can be imported</AlertTitle>
          <AlertDescription className="text-emerald-900">
            {preview.warningRows > 0
              ? `${formatCount(preview.warningRows)} ${preview.warningRows === 1 ? 'row has' : 'rows have'} warnings. Review them before importing: warnings do not stop the import.`
              : 'No problems were found.'}
          </AlertDescription>
        </Alert>
      ) : (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
          <CircleAlert aria-hidden />
          <AlertTitle>This batch cannot be imported</AlertTitle>
          <AlertDescription>{preview.blockedReason}</AlertDescription>
        </Alert>
      )}

      {headerWarnings.length > 0 ? (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <TriangleAlert aria-hidden />
          <AlertTitle>Column warnings</AlertTitle>
          <AlertDescription className="text-amber-900">
            <ImportIssueList issues={headerWarnings} />
          </AlertDescription>
        </Alert>
      ) : null}

      {preview.status === 'OK' ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SummaryFigure label="Rows" value={preview.totalRows} />
            <SummaryFigure label="Valid rows" value={preview.validRows} tone="ok" />
            <SummaryFigure label="Rows with errors" value={preview.invalidRows} tone="error" />
            <SummaryFigure label="Rows with warnings" value={preview.warningRows} tone="warning" />
          </dl>
          <div className="overflow-hidden rounded-lg border bg-card shadow-card">
            <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center">
              <Select
                value={filter}
                onValueChange={(next) => {
                  setFilter(next as RowFilter)
                  setPage(1)
                }}
              >
                <SelectTrigger aria-label="Show rows" className="w-full bg-background sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ROW_FILTERS) as RowFilter[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {ROW_FILTERS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DataTable
              columns={columns}
              rows={pageRows}
              getRowId={(row) => row.rowId}
              caption="Validation result of each row"
              emptyState={<EmptyState title="No rows match" description="Choose another filter to see other rows." />}
            />
            {rows.length > 0 ? (
              <TablePagination
                page={currentPage}
                pageSize={PAGE_SIZE}
                total={rows.length}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  )
}
