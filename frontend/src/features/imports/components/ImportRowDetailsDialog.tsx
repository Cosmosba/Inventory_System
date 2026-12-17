import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { getErrorMessage } from '@/lib/api/apiError'
import { formatRawCellValue, IMPORT_CATEGORY_PRESENTATION, isImportCategory } from '../formatting/importPresentation'
import type { ImportPermissions } from '../hooks/useImportPermissions'
import { useImportBatchRow } from '../hooks/useImportQueries'
import type { ImportRow, ImportValidationIssue } from '../types/import.types'
import { ImportIssueList, ImportRowOutcome } from './ImportRowParts'
import { ImportRowStatusBadge } from './ImportStatusBadges'

export interface ImportRowSelection {
  rowId: string
  rowNumber: number
  /** Issues from the validation shown on the page, when the row was validated there. */
  issues?: readonly ImportValidationIssue[]
}

interface ImportRowDetailsDialogProps {
  batchId: string
  entityType: string
  selection: ImportRowSelection | null
  permissions: ImportPermissions
  onClose: () => void
}

/** The original cells of a row, in the order of the uploaded columns, exactly as stored. */
function OriginalValues({ row }: { row: ImportRow }) {
  const entries = Object.entries(row.rawData)
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">The row has no values.</p>
  return (
    <dl className="divide-y rounded-md border text-sm">
      {entries.map(([column, value]) => {
        const text = formatRawCellValue(value)
        return (
          <div key={column} className="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
            <dt className="font-medium break-words text-muted-foreground">{column}</dt>
            <dd className="break-words whitespace-pre-wrap">
              {text === '' ? <span className="text-muted-foreground">Blank</span> : text}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** One row of a batch: its original values, its validation issues and what the import did with it. */
export function ImportRowDetailsDialog({ batchId, entityType, selection, permissions, onClose }: ImportRowDetailsDialogProps) {
  const query = useImportBatchRow(batchId, selection?.rowId ?? null)
  const row = query.data
  const tagNote = row?.executionNotes?.assetTag
  const presentation = isImportCategory(entityType) ? IMPORT_CATEGORY_PRESENTATION[entityType] : undefined

  return (
    <Dialog open={selection !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Row {selection?.rowNumber}</DialogTitle>
          <DialogDescription>
            Worksheet row {selection?.rowNumber} (row 1 holds the headers). Values are shown exactly as uploaded.
          </DialogDescription>
        </DialogHeader>
        {query.isPending ? (
          <LoadingState label="Loading the row…" />
        ) : query.isError || !row ? (
          <ErrorState title="The row could not be loaded" message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
        ) : (
          <div className="space-y-5">
            {selection?.issues ? (
              <section aria-labelledby="row-validation-heading" className="space-y-2">
                <h3 id="row-validation-heading" className="text-sm font-semibold">
                  Validation
                </h3>
                {selection.issues.length > 0 ? (
                  <ImportIssueList issues={selection.issues} />
                ) : (
                  <p className="text-sm text-muted-foreground">No problems were found in this row.</p>
                )}
              </section>
            ) : null}
            <section aria-labelledby="row-outcome-heading" className="space-y-2">
              <h3 id="row-outcome-heading" className="flex items-center gap-2 text-sm font-semibold">
                Import result <ImportRowStatusBadge status={row.status} />
              </h3>
              <ImportRowOutcome row={row} entityType={entityType} permissions={permissions} />
              {tagNote ? (
                <dl className="grid gap-x-6 gap-y-2 rounded-md border bg-muted/30 p-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">Asset Tag in the file</dt>
                    <dd className="font-mono break-all">{tagNote.supplied}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Asset tag given to the asset</dt>
                    <dd className="font-mono break-all">{tagNote.assigned}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-muted-foreground">Explanation</dt>
                    <dd className="break-words">{tagNote.message}</dd>
                  </div>
                </dl>
              ) : null}
            </section>
            <section aria-labelledby="row-values-heading" className="space-y-2">
              <h3 id="row-values-heading" className="text-sm font-semibold">
                Original values
              </h3>
              <OriginalValues row={row} />
              {presentation ? (
                <p className="text-xs text-muted-foreground">
                  References such as category, department and location names are matched to existing records by the
                  backend; the names above are what the file contained.
                </p>
              ) : null}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
