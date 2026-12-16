import { ArrowRight } from 'lucide-react'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import type { EmployeeDepartmentTransfer } from '../types/employee.types'

/** Recorded department transfers, newest first (as the backend orders them). */
export function EmployeeDepartmentHistory({ transfers }: { transfers: readonly EmployeeDepartmentTransfer[] }) {
  if (transfers.length === 0) {
    return <p className="text-sm text-muted-foreground">No department transfers have been recorded.</p>
  }
  return (
    <ol className="space-y-4">
      {transfers.map((transfer) => (
        <li key={transfer.id} className="relative border-l-2 border-primary/25 pl-4">
          <p className="text-xs font-medium text-muted-foreground">
            Effective <time dateTime={transfer.effectiveDate.slice(0, 10)}>{formatCalendarDate(transfer.effectiveDate)}</time>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
            <span className={transfer.fromDepartment ? undefined : 'text-muted-foreground'}>
              {transfer.fromDepartment?.name ?? 'No department'}
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
            <span className="font-medium">{transfer.toDepartment.name}</span>
          </p>
          {transfer.reason ? <p className="mt-1 text-sm text-muted-foreground">{transfer.reason}</p> : null}
        </li>
      ))}
    </ol>
  )
}
