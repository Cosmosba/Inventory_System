import { Building2 } from 'lucide-react'
import { Link } from 'react-router'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatInactiveEmployeeStatus, formatRecipientName } from '../formatting/assignmentPresentation'
import type { Assignment } from '../types/assignment.types'

interface AssignmentRecipientProps {
  assignment: Pick<Assignment, 'employee' | 'department'>
  /** Link the employee to their page (needs employees.view). */
  linkEmployee: boolean
  /** Show the department recorded with the assignment. */
  showDepartment?: boolean
}

/**
 * The employee who received the asset, and the department recorded for the
 * assignment (the employee's department at that time). Assignments are made
 * to employees only; the department is shown as context, never as the
 * recipient.
 */
export function AssignmentRecipient({ assignment, linkEmployee, showDepartment = true }: AssignmentRecipientProps) {
  const { employee, department } = assignment
  const name = formatRecipientName(employee)
  const inactiveStatus = formatInactiveEmployeeStatus(employee.status)
  return (
    <div className="min-w-0">
      <p className="flex flex-wrap items-baseline gap-x-2">
        {linkEmployee ? (
          <Link to={RECORD_PATHS.employee(employee.id)} className="font-medium text-primary hover:underline">
            {name}
          </Link>
        ) : (
          <span className="font-medium">{name}</span>
        )}
        {inactiveStatus ? <span className="text-xs text-muted-foreground">({inactiveStatus})</span> : null}
      </p>
      {showDepartment && department ? (
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Building2 className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">Department at assignment: </span>
          <span className="truncate">{department.name}</span>
        </p>
      ) : null}
    </div>
  )
}
