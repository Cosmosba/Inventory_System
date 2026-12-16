import type { AssetStatus } from '@/features/assets'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import type { Assignment } from '../types/assignment.types'

/**
 * Assignment rules the backend enforces (server/src/services/assignmentService.ts),
 * used to offer only actions it would accept. The backend checks again on
 * every request.
 *
 * - Assign: the asset must be Available; the employee must be Active.
 * - Return: only an open assignment (not yet returned) of an assigned asset.
 */
export function canAssignAssetInStatus(status: AssetStatus): boolean {
  return status === 'AVAILABLE'
}

export function isOpenAssignment(assignment: Pick<Assignment, 'returnedAt'>): boolean {
  return assignment.returnedAt === null
}

/**
 * An open assignment whose expected return date has passed. Only possible
 * when a due date was recorded; the backend keeps no other notion of overdue.
 */
export function isAssignmentOverdue(
  assignment: Pick<Assignment, 'returnedAt' | 'expectedReturnDate'>,
  today: string = getTodayAsIsoDate(),
): boolean {
  if (!isOpenAssignment(assignment) || !assignment.expectedReturnDate) return false
  return assignment.expectedReturnDate.slice(0, 10) < today
}
