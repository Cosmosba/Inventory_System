import { Link } from 'react-router'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import { formatRepairCost } from '../formatting/maintenancePresentation'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { MaintenanceStatusBadge } from './MaintenanceStatusBadge'

/** An asset's maintenance records, as the backend orders them (most recently reported first). */
export function MaintenanceHistoryList({ records }: { records: readonly MaintenanceRecord[] }) {
  if (records.length === 0) {
    return <p className="text-sm text-muted-foreground">This asset has no maintenance records.</p>
  }
  return (
    <ul className="divide-y rounded-md border" aria-label="Maintenance records">
      {records.map((record) => {
        const cost = formatRepairCost(record.repairCost)
        return (
          <li key={record.id} className="flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0 space-y-0.5">
              <Link
                to={RECORD_PATHS.maintenance(record.id)}
                className="line-clamp-2 text-sm font-medium text-foreground hover:text-primary hover:underline"
              >
                {record.problemDescription}
              </Link>
              <p className="text-xs text-muted-foreground">
                Reported {formatCalendarDate(record.reportedDate)}
                {record.resolvedDate ? ` · resolved ${formatCalendarDate(record.resolvedDate)}` : ''}
                {record.technician ? ` · ${record.technician}` : ''}
                {cost ? ` · cost ${cost}` : ''}
              </p>
            </div>
            <MaintenanceStatusBadge status={record.status} className="shrink-0" />
          </li>
        )
      })}
    </ul>
  )
}
