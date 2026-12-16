import type { EmployeeStatus } from '../types/employee.types'

/** Human-readable labels and badge colours for the backend's EmployeeStatus values. */
export const EMPLOYEE_STATUS_PRESENTATION: Record<
  EmployeeStatus,
  { label: string; badgeClassName: string; dotClassName: string }
> = {
  ACTIVE: {
    label: 'Active',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  INACTIVE: {
    label: 'Inactive',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
  TRANSFERRED: {
    label: 'Transferred',
    badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClassName: 'bg-sky-500',
  },
  TERMINATED: {
    label: 'Terminated',
    badgeClassName: 'border-red-200 bg-red-50 text-red-800',
    dotClassName: 'bg-red-500',
  },
}

export function getEmployeeStatusLabel(status: EmployeeStatus): string {
  return EMPLOYEE_STATUS_PRESENTATION[status].label
}
