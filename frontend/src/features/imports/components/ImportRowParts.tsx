import { CircleAlert, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/utilities/classNames'
import { IMPORT_CATEGORY_PRESENTATION, isImportCategory } from '../formatting/importPresentation'
import type { ImportPermissions } from '../hooks/useImportPermissions'
import type { ImportHeaderIssue, ImportRow, ImportValidationIssue } from '../types/import.types'

/** Validation issues as the backend reported them: severity, column, message and the offending value. */
export function ImportIssueList({
  issues,
  limit,
  className,
}: {
  issues: readonly (ImportValidationIssue | ImportHeaderIssue)[]
  /** Show only the first issues and how many more there are. */
  limit?: number
  className?: string
}) {
  const shown = limit === undefined ? issues : issues.slice(0, limit)
  const hidden = issues.length - shown.length
  return (
    <ul className={cn('space-y-1.5 text-sm', className)}>
      {shown.map((issue, index) => {
        const isError = issue.severity === 'ERROR'
        const Icon = isError ? CircleAlert : TriangleAlert
        return (
          <li key={`${issue.code}-${issue.column ?? ''}-${index}`} className="flex min-w-0 items-start gap-2">
            <Icon
              className={cn('mt-0.5 size-4 shrink-0', isError ? 'text-destructive' : 'text-amber-600')}
              aria-hidden
            />
            <span className="min-w-0 break-words">
              <span className="sr-only">{isError ? 'Error: ' : 'Warning: '}</span>
              {issue.column ? <span className="font-medium">{issue.column}: </span> : null}
              {issue.message}
              {'value' in issue && issue.value ? (
                <span className="text-muted-foreground"> (value: “{issue.value}”)</span>
              ) : null}
            </span>
          </li>
        )
      })}
      {hidden > 0 ? (
        <li className="pl-6 text-xs text-muted-foreground">
          and {hidden} more {hidden === 1 ? 'issue' : 'issues'}
        </li>
      ) : null}
    </ul>
  )
}

/** The record a successful row created, linked when its type has a page the user may open. */
function CreatedRecord({ row, entityType, permissions }: { row: ImportRow; entityType: string; permissions: ImportPermissions }) {
  if (!row.createdEntityId) return null
  const presentation = isImportCategory(entityType) ? IMPORT_CATEGORY_PRESENTATION[entityType] : undefined
  const canLink =
    presentation?.recordPath !== undefined &&
    presentation.recordPermission !== undefined &&
    permissions.canOpen(presentation.recordPermission)
  if (canLink) {
    return (
      <Link to={presentation.recordPath!(row.createdEntityId)} className="text-primary hover:underline">
        Open the created record
      </Link>
    )
  }
  return <span className="text-muted-foreground">Record created</span>
}

/**
 * What happened to a row on import: the error of a failed row, the asset tag
 * note of an asset row, the created record. Pending rows have no outcome yet.
 */
export function ImportRowOutcome({
  row,
  entityType,
  permissions,
}: {
  row: ImportRow
  entityType: string
  permissions: ImportPermissions
}) {
  const tagNote = row.executionNotes?.assetTag
  if (row.status === 'PENDING') return <span className="text-muted-foreground">Not imported yet</span>
  return (
    <div className="min-w-0 space-y-1 text-sm">
      {row.errorMessage ? <p className="break-words text-destructive">{row.errorMessage}</p> : null}
      {tagNote ? (
        <p className="break-words">
          Asset tag {tagNote.outcome === 'PRESERVED' ? 'kept' : 'replaced'}:{' '}
          <span className="font-mono text-xs">{tagNote.assigned}</span>
          {tagNote.outcome === 'REPLACED' ? (
            <span className="text-muted-foreground">
              {' '}
              (file had <span className="font-mono text-xs">{tagNote.supplied}</span>)
            </span>
          ) : null}
        </p>
      ) : null}
      {row.status === 'SUCCESS' ? <CreatedRecord row={row} entityType={entityType} permissions={permissions} /> : null}
    </div>
  )
}
