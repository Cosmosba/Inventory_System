import { StatusBadge } from '@/components/data-display/StatusBadge'
import { EMPLOYEE_STATUS_PRESENTATION } from '../formatting/employeeStatusPresentation'
import type { EmployeeStatus } from '../types/employee.types'

/** The employment status as a coloured badge. */
export function EmployeeStatusBadge({ status, className }: { status: EmployeeStatus; className?: string }) {
  const presentation = EMPLOYEE_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}
