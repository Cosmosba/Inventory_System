import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import type { Assignment } from '../types/assignment.types'

export type AssignmentBadgeState = 'active' | 'overdue' | 'returned'

/** Labels and colours of an assignment's state. */
export const ASSIGNMENT_STATE_PRESENTATION: Record<AssignmentBadgeState, StatusBadgeTone & { label: string }> = {
  active: {
    label: 'Active',
    badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClassName: 'bg-sky-500',
  },
  overdue: {
    label: 'Overdue',
    badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClassName: 'bg-amber-500',
  },
  returned: {
    label: 'Returned',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
}

/** "First Last (No. 123)" — the number only when the employee has one. */
export function formatRecipientName(employee: Assignment['employee']): string {
  const name = formatPersonName(employee)
  return employee.employeeNumber ? `${name} (No. ${employee.employeeNumber})` : name
}

/** The employee's status when not active, e.g. "Terminated", to show next to a past recipient. */
export function formatInactiveEmployeeStatus(status: string): string | null {
  if (status === 'ACTIVE') return null
  return status.charAt(0) + status.slice(1).toLowerCase()
}
