import { useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Download, Play, RefreshCw, RotateCcw, ShieldCheck, TriangleAlert, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { buildFilteredListPath, MODULE_PAGE_PATHS } from '@/config/routePaths'
import { useFileDownload } from '@/hooks/useFileDownload'
import { getErrorMessage } from '@/lib/api/apiError'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { downloadImportErrorReport } from '../api/importApi'
import { IMPORT_BATCH_STATUS_PRESENTATION, IMPORT_CATEGORY_PRESENTATION, isImportCategory } from '../formatting/importPresentation'
import { useExecuteImportBatch, useRetryImportBatch, useValidateImportBatch } from '../hooks/useImportMutations'
import { getImportBatchActions, hasRowsNeedingAttention } from '../rules/importBatchRules'
import { IMPORT_MAX_EXECUTION_ATTEMPTS } from '../rules/importLimits'
import type { ImportBatchSummary, ImportExecutionOutcome, ImportValidationResult } from '../types/import.types'

type ConfirmKind = 'execute' | 'resume' | 'retry'

interface ImportExecutionPanelProps {
  batch: ImportBatchSummary
  /** When the batch shown was read from the backend (ms), to judge leases and re-reads. */
  batchReadAt: number
  isRefreshing: boolean
  onRefresh: () => void
  mayExecute: boolean
  validation: ImportValidationResult | undefined
}

function OutcomeAlert({ outcome, batch }: { outcome: ImportExecutionOutcome; batch: ImportBatchSummary }) {
  switch (outcome.kind) {
    case 'completed':
      return outcome.status === 'COMPLETED' ? (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
          <CircleCheck aria-hidden />
          <AlertTitle>Import completed</AlertTitle>
          <AlertDescription className="text-emerald-900">
            {formatCount(batch.successfulRows)} of {formatCount(batch.totalRows)} rows imported.
          </AlertDescription>
        </Alert>
      ) : (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900">
          <TriangleAlert aria-hidden />
          <AlertTitle>Import finished with errors</AlertTitle>
          <AlertDescription className="text-amber-900">
            {formatCount(batch.successfulRows)} rows imported; {formatCount(batch.failedRows)} failed. The failed rows are
            listed below with their reasons.
          </AlertDescription>
        </Alert>
      )
    case 'failed':
      return (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
          <CircleAlert aria-hidden />
          <AlertTitle>The import stopped</AlertTitle>
          <AlertDescription>
            {outcome.message} Rows imported before it stopped were kept.
          </AlertDescription>
        </Alert>
      )
    case 'uncertain':
      return (
        <Alert className="border-amber-200 bg-amber-50 text-amber-900" role="alert">
          <TriangleAlert aria-hidden />
          <AlertTitle>The result of the import could not be confirmed</AlertTitle>
          <AlertDescription className="space-y-1 text-amber-900">
            <p>
              No complete answer arrived, so rows may or may not have been imported. The batch was read again from the
              server: it is now “{IMPORT_BATCH_STATUS_PRESENTATION[batch.status].label}”, with{' '}
              {formatCount(batch.successfulRows)} {batch.successfulRows === 1 ? 'row' : 'rows'} imported.
            </p>
            <p>
              Do not upload the workbook again. Use “Refresh status” to see the latest state; the import is never
              repeated automatically.
            </p>
            {outcome.message ? <p className="text-xs">{outcome.message}</p> : null}
          </AlertDescription>
        </Alert>
      )
    case 'rejected':
      return (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
          <CircleAlert aria-hidden />
          <AlertTitle>The batch could not be imported</AlertTitle>
          <AlertDescription>{outcome.message}</AlertDescription>
        </Alert>
      )
  }
}

/**
 * Validating, importing, resetting and resuming a batch, offered only in the
 * states the backend accepts. The import is synchronous: the request returns
 * when every row has been processed. It is never sent twice by itself.
 */
export function ImportExecutionPanel({ batch, batchReadAt, isRefreshing, onRefresh, mayExecute, validation }: ImportExecutionPanelProps) {
  const validate = useValidateImportBatch()
  const execute = useExecuteImportBatch(batch.id)
  const retry = useRetryImportBatch(batch.id)
  const errorReport = useFileDownload()
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)
  const [outcome, setOutcome] = useState<ImportExecutionOutcome | null>(null)
  // Set when an import answer was lost: no import is offered until the batch has been read again since.
  const [uncertainAt, setUncertainAt] = useState<number | null>(null)
  const sending = useRef(false)

  const actions = getImportBatchActions(batch, { mayExecute, validation, now: new Date(batchReadAt) })
  const awaitingReRead = uncertainAt !== null && batchReadAt <= uncertainAt
  const category = isImportCategory(batch.entityType) ? batch.entityType : null
  const noun = category ? IMPORT_CATEGORY_PRESENTATION[category].noun : 'records'
  const singular = category ? IMPORT_CATEGORY_PRESENTATION[category].singular : 'record'
  const busy = execute.isPending || retry.isPending || validate.isPending

  function runValidation() {
    if (sending.current) return
    sending.current = true
    setOutcome(null)
    validate.mutate(batch.id, {
      onError: (error) => toast.error(`The batch could not be checked. ${getErrorMessage(error)}`),
      onSettled: () => {
        sending.current = false
      },
    })
  }

  function runExecution() {
    if (sending.current) return
    sending.current = true
    execute.mutate(undefined, {
      onSuccess: (result) => {
        setOutcome(result)
        if (result.kind === 'uncertain') setUncertainAt(Date.now())
        if (result.kind === 'completed') {
          if (result.status === 'COMPLETED') toast.success('Import completed.')
          else toast.warning('Import finished with errors.')
        }
      },
      onError: (error) => toast.error(`The import was not started. ${getErrorMessage(error)}`),
      onSettled: () => {
        sending.current = false
        setConfirm(null)
      },
    })
  }

  function runRetry() {
    if (sending.current) return
    sending.current = true
    retry.mutate(undefined, {
      onSuccess: (result) => {
        setOutcome(null)
        toast.success(`Batch reset: ${result.rowsReset} failed ${result.rowsReset === 1 ? 'row is' : 'rows are'} ready to import again.`)
      },
      onError: (error) => toast.error(`The batch could not be reset. ${getErrorMessage(error)}`),
      onSettled: () => {
        sending.current = false
        setConfirm(null)
      },
    })
  }

  const rowsToImport = batch.status === 'PENDING' ? (validation?.preview.validRows ?? batch.pendingRows) : batch.pendingRows
  const warnings = validation?.preview.batchId === batch.id ? validation.preview.warningRows : 0

  let body: ReactNode
  if (execute.isPending) {
    body = (
      <p className="flex items-start gap-2 text-sm" role="status">
        <Spinner className="mt-0.5" />
        <span>
          Importing {formatCount(rowsToImport)} rows. This can take a few minutes; keep this page open. The import is
          not repeated if the connection drops: the batch’s status shows what was imported.
        </span>
      </p>
    )
  } else if (!mayExecute) {
    body = (
      <p className="text-sm text-muted-foreground">
        Validating and importing batches requires the import permission.
      </p>
    )
  } else if (batch.status === 'PENDING') {
    body = (
      <div className="space-y-3 text-sm">
        {actions.executeBlock === 'not-validated' ? (
          <p>Check the rows before importing. Validation imports nothing; it reports every problem it finds.</p>
        ) : actions.executeBlock === 'validation-failed' ? (
          <p>
            Rows with errors cannot be corrected here. Correct the workbook and upload it again as a new batch; this
            batch stays in the history, unimported.
          </p>
        ) : actions.executeBlock === 'attempts-exhausted' ? (
          <p>This batch has used all {IMPORT_MAX_EXECUTION_ATTEMPTS} import attempts. Upload the workbook again as a new batch.</p>
        ) : (
          <p>
            All rows passed validation. Importing creates {formatCount(rowsToImport)} new {noun}
            {warnings > 0 ? `; ${formatCount(warnings)} ${warnings === 1 ? 'row has' : 'rows have'} warnings` : ''}.
          </p>
        )}
      </div>
    )
  } else if (batch.status === 'PENDING_RETRY') {
    body = (
      <p className="text-sm">
        The failed rows were reset. Importing again processes the {formatCount(batch.pendingRows)} rows not yet
        imported; rows already imported are not imported twice. {actions.attemptsLeft} of {IMPORT_MAX_EXECUTION_ATTEMPTS}{' '}
        attempts left.
      </p>
    )
  } else if (batch.status === 'IN_PROGRESS') {
    body = actions.canResume ? (
      <p className="text-sm">
        The import of this batch stopped without finishing: its lease expired
        {batch.leaseExpiresAt ? ` at ${formatDateTime(batch.leaseExpiresAt)}` : ''}. Resuming continues with the{' '}
        {formatCount(batch.pendingRows)} rows not yet imported; rows already imported are kept and not imported again.
      </p>
    ) : (
      <p className="text-sm">
        An import of this batch is running
        {batch.leaseExpiresAt ? ` (it holds the batch until ${formatDateTime(batch.leaseExpiresAt)} unless it finishes or renews)` : ''}.
        Refresh the status to follow it. If it stops without finishing, it can be resumed once that time has passed.
      </p>
    )
  } else if (batch.status === 'FAILED') {
    body = (
      <div className="space-y-2 text-sm">
        {batch.executionError ? (
          <p>
            <span className="font-medium">Reason recorded:</span> {batch.executionError}
          </p>
        ) : null}
        {actions.canRetry ? (
          <p>
            Resetting makes the failed rows importable again ({actions.attemptsLeft} of {IMPORT_MAX_EXECUTION_ATTEMPTS}{' '}
            attempts left). Rows already imported stay imported.
          </p>
        ) : (
          <p>This batch has no import attempts left. Correct the workbook and upload it again as a new batch.</p>
        )}
      </div>
    )
  } else {
    // The card description already says how the import ended.
    body = <p className="text-sm text-muted-foreground">This batch can no longer be changed.</p>
  }

  return (
    <Card>
      <CardHeader className="gap-1">
        <CardTitle>Import</CardTitle>
        <CardDescription>{IMPORT_BATCH_STATUS_PRESENTATION[batch.status].description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {outcome ? <OutcomeAlert outcome={outcome} batch={batch} /> : null}
        {body}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {actions.canValidate ? (
            <Button variant={actions.canExecute ? 'outline' : 'default'} onClick={runValidation} disabled={busy}>
              {validate.isPending ? <Spinner /> : <ShieldCheck aria-hidden />}
              {validate.isPending ? 'Checking rows…' : validation?.preview.batchId === batch.id ? 'Check again' : 'Check rows'}
            </Button>
          ) : null}
          {actions.canExecute ? (
            <Button onClick={() => setConfirm('execute')} disabled={busy || awaitingReRead}>
              <Play aria-hidden />
              {batch.status === 'PENDING_RETRY'
                ? `Import the ${formatCount(batch.pendingRows)} remaining ${batch.pendingRows === 1 ? 'row' : 'rows'}`
                : `Import ${formatCount(rowsToImport)} ${rowsToImport === 1 ? 'row' : 'rows'}`}
            </Button>
          ) : null}
          {actions.canResume ? (
            <Button onClick={() => setConfirm('resume')} disabled={busy || awaitingReRead}>
              <Play aria-hidden />
              Resume the import
            </Button>
          ) : null}
          {actions.canRetry ? (
            <Button onClick={() => setConfirm('retry')} disabled={busy || awaitingReRead}>
              <RotateCcw aria-hidden />
              Reset failed rows for retry
            </Button>
          ) : null}
          {mayExecute && category && (actions.executeBlock === 'validation-failed' || actions.executeBlock === 'attempts-exhausted' || (batch.status === 'FAILED' && !actions.canRetry)) ? (
            <Button asChild variant="outline">
              <Link to={buildFilteredListPath(MODULE_PAGE_PATHS.newImport, { category })}>
                <Upload aria-hidden />
                Upload a corrected workbook
              </Link>
            </Button>
          ) : null}
          {hasRowsNeedingAttention(batch) ? (
            <Button
              variant="outline"
              disabled={errorReport.isPending}
              onClick={() =>
                errorReport.mutate(
                  {
                    fetchFile: () => downloadImportErrorReport(batch.id),
                    fallbackFilename: `import-errors-${batch.id.slice(0, 8)}.csv`,
                  },
                  {
                    onSuccess: (filename) =>
                      filename ? toast.success(`Downloaded ${filename}.`) : toast.info('The batch has no failed or skipped rows.'),
                    onError: (error) => toast.error(`The error report could not be downloaded. ${getErrorMessage(error)}`),
                  },
                )
              }
            >
              {errorReport.isPending ? <Spinner /> : <Download aria-hidden />}
              Download failed rows (CSV)
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onRefresh} disabled={isRefreshing || execute.isPending}>
            <RefreshCw className={isRefreshing ? 'animate-spin' : undefined} aria-hidden />
            Refresh status
          </Button>
        </div>
        {awaitingReRead ? (
          <p className="text-xs text-muted-foreground">Import actions are available again once the status has been refreshed.</p>
        ) : null}
      </CardContent>

      <ConfirmationDialog
        open={confirm === 'execute'}
        onOpenChange={(open) => (open ? undefined : setConfirm(null))}
        title={`Import ${formatCount(rowsToImport)} ${rowsToImport === 1 ? 'row' : 'rows'}?`}
        description={
          <span className="block space-y-2">
            <span className="block">
              Each row creates a new {singular} from
              “{batch.fileName}”. Existing records are not changed. Rows that fail are reported and do not stop the
              others.
            </span>
            <span className="block font-medium text-foreground">
              Imported records are not removed if you change your mind: they would have to be corrected one by one.
            </span>
            {warnings > 0 ? (
              <span className="block">{formatCount(warnings)} {warnings === 1 ? 'row has' : 'rows have'} warnings; review them first if you have not.</span>
            ) : null}
            <span className="block">The import runs while you wait and can take a few minutes.</span>
          </span>
        }
        confirmLabel="Import now"
        isPending={execute.isPending}
        onConfirm={runExecution}
      />
      <ConfirmationDialog
        open={confirm === 'resume'}
        onOpenChange={(open) => (open ? undefined : setConfirm(null))}
        title="Resume the interrupted import?"
        description={`The import continues with the ${formatCount(batch.pendingRows)} rows not yet imported. Rows already imported are not imported again.`}
        confirmLabel="Resume import"
        isPending={execute.isPending}
        onConfirm={runExecution}
      />
      <ConfirmationDialog
        open={confirm === 'retry'}
        onOpenChange={(open) => (open ? undefined : setConfirm(null))}
        title="Reset the failed rows?"
        description={`The failed rows become ready to import again and the batch can be imported once more (${actions.attemptsLeft} of ${IMPORT_MAX_EXECUTION_ATTEMPTS} attempts left). Nothing is imported until you start the import.`}
        confirmLabel="Reset for retry"
        isPending={retry.isPending}
        onConfirm={runRetry}
      />
    </Card>
  )
}
