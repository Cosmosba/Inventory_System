import { Link } from 'react-router'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetConditionBadge } from '@/features/assets'
import { formatCalendarDate, formatDate } from '@/lib/formatting/dateFormatting'
import type { Assignment } from '../types/assignment.types'
import { AssignmentRecipient } from './AssignmentRecipient'
import { AssignmentStateBadge } from './AssignmentStateBadge'

/** An asset's assignments, newest first: recipient, dates and return details, each linked to its record. */
export function AssignmentHistoryList({
  assignments,
  linkEmployees,
}: {
  assignments: readonly Assignment[]
  linkEmployees: boolean
}) {
  if (assignments.length === 0) {
    return <p className="text-sm text-muted-foreground">This asset has never been assigned.</p>
  }
  return (
    <ol className="divide-y" aria-label="Assignment history">
      {assignments.map((assignment) => (
        <li key={assignment.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:justify-between sm:gap-4">
          <div className="min-w-0 space-y-1">
            <AssignmentRecipient assignment={assignment} linkEmployee={linkEmployees} />
            <p className="text-xs text-muted-foreground">
              {formatDate(assignment.assignedAt)} – {assignment.returnedAt ? formatDate(assignment.returnedAt) : 'now'}
              {assignment.expectedReturnDate && !assignment.returnedAt
                ? ` · expected back ${formatCalendarDate(assignment.expectedReturnDate)}`
                : ''}
            </p>
            {assignment.returnCondition ? (
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                Returned in condition <AssetConditionBadge condition={assignment.returnCondition} />
              </p>
            ) : null}
            {assignment.returnNotes ? (
              <p className="text-xs whitespace-pre-line text-muted-foreground">“{assignment.returnNotes}”</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
            <AssignmentStateBadge assignment={assignment} />
            <Link to={RECORD_PATHS.assignment(assignment.id)} className="text-xs font-medium text-primary hover:underline">
              Details
              <span className="sr-only">
                {' '}
                of the assignment to {assignment.employee.firstName} {assignment.employee.lastName} on{' '}
                {formatDate(assignment.assignedAt)}
              </span>
            </Link>
          </div>
        </li>
      ))}
    </ol>
  )
}
