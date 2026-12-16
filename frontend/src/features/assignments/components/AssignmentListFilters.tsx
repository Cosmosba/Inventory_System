import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import type { AssignmentState } from '../types/assignment.types'

const ALL = 'all'

interface AssignmentStateFilterProps {
  /** '' for all assignments. */
  value: AssignmentState | ''
  onChange: (state: AssignmentState | '') => void
  className?: string
}

/** Active (not yet returned) or returned assignments: the backend's `open` parameter. */
export function AssignmentStateFilter({ value, onChange, className }: AssignmentStateFilterProps) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as AssignmentState))}>
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All assignments</SelectItem>
        <SelectItem value="open">Active</SelectItem>
        <SelectItem value="returned">Returned</SelectItem>
      </SelectContent>
    </Select>
  )
}

interface AssignmentSortSelectProps {
  value: 'asc' | 'desc'
  onChange: (order: 'asc' | 'desc') => void
  className?: string
}

/** The backend sorts assignments by assignment date only. */
export function AssignmentSortSelect({ value, onChange, className }: AssignmentSortSelectProps) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next === 'asc' ? 'asc' : 'desc')}>
      <SelectTrigger aria-label="Sort by" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="desc">Newest assigned first</SelectItem>
        <SelectItem value="asc">Oldest assigned first</SelectItem>
      </SelectContent>
    </Select>
  )
}

interface AssignmentDateRangeFilterProps {
  from: string
  to: string
  onChange: (key: 'dateFrom' | 'dateTo', value: string) => void
}

/** Assignment date range (inclusive). A date is applied once complete; clearing an input removes it. */
export function AssignmentDateRangeFilter({ from, to, onChange }: AssignmentDateRangeFilterProps) {
  return (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <Input
        type="date"
        aria-label="Assigned from"
        value={from}
        max={to || undefined}
        onChange={(event) => onChange('dateFrom', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
      <span className="text-sm text-muted-foreground" aria-hidden>
        –
      </span>
      <Input
        type="date"
        aria-label="Assigned to"
        value={to}
        min={from || undefined}
        onChange={(event) => onChange('dateTo', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
    </div>
  )
}
