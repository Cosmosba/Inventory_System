import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { getEmployeeStatusLabel } from '../formatting/employeeStatusPresentation'
import { EMPLOYEE_STATUSES, type EmployeeStatus } from '../types/employee.types'

const ALL_STATUSES = 'all'

interface EmployeeStatusFilterProps {
  /** '' for all statuses. */
  value: EmployeeStatus | ''
  onChange: (status: EmployeeStatus | '') => void
  className?: string
}

/** List filter by employment status (the backend's `status` query parameter). */
export function EmployeeStatusFilter({ value, onChange, className }: EmployeeStatusFilterProps) {
  return (
    <Select
      value={value || ALL_STATUSES}
      onValueChange={(next) => onChange(next === ALL_STATUSES ? '' : (next as EmployeeStatus))}
    >
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
        {EMPLOYEE_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {getEmployeeStatusLabel(status)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
