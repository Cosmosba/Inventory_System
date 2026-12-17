import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { MAINTENANCE_SORT_OPTIONS, MAINTENANCE_STATUS_PRESENTATION } from '../formatting/maintenancePresentation'
import { MAINTENANCE_STATUSES, type MaintenanceSortField, type MaintenanceStatus } from '../types/maintenance.types'

const ALL = 'all'

/** One status at a time: the backend's `status` filter takes a single value. */
export function MaintenanceStatusFilter({
  value,
  onChange,
  className,
}: {
  value: MaintenanceStatus | ''
  onChange: (status: MaintenanceStatus | '') => void
  className?: string
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as MaintenanceStatus))}>
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All statuses</SelectItem>
        {MAINTENANCE_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {MAINTENANCE_STATUS_PRESENTATION[status].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function MaintenanceSortSelect({
  sortBy,
  sortOrder,
  onChange,
  className,
}: {
  sortBy: MaintenanceSortField
  sortOrder: 'asc' | 'desc'
  onChange: (sort: { sortBy: MaintenanceSortField; sortOrder: 'asc' | 'desc' }) => void
  className?: string
}) {
  const current = `${sortBy}:${sortOrder}`
  const known = MAINTENANCE_SORT_OPTIONS.some((option) => option.value === current)
  return (
    <Select
      value={known ? current : undefined}
      onValueChange={(next) => {
        const option = MAINTENANCE_SORT_OPTIONS.find((entry) => entry.value === next)
        if (option) onChange({ sortBy: option.sortBy, sortOrder: option.sortOrder })
      }}
    >
      <SelectTrigger aria-label="Sort by" className={cn('w-full bg-background', className)}>
        <SelectValue placeholder="Sort" />
      </SelectTrigger>
      <SelectContent>
        {MAINTENANCE_SORT_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
