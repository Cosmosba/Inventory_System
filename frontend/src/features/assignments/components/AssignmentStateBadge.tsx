import { StatusBadge } from '@/components/data-display/StatusBadge'
import { ASSIGNMENT_STATE_PRESENTATION } from '../formatting/assignmentPresentation'
import { isAssignmentOverdue, isOpenAssignment } from '../rules/assignmentRules'
import type { Assignment } from '../types/assignment.types'

/** Active, Overdue (active past its expected return date) or Returned. */
export function AssignmentStateBadge({
  assignment,
  className,
}: {
  assignment: Pick<Assignment, 'returnedAt' | 'expectedReturnDate'>
  className?: string
}) {
  const state = !isOpenAssignment(assignment) ? 'returned' : isAssignmentOverdue(assignment) ? 'overdue' : 'active'
  const presentation = ASSIGNMENT_STATE_PRESENTATION[state]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}
