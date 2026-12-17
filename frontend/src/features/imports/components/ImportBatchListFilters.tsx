import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { IMPORT_BATCH_STATUS_PRESENTATION, IMPORT_CATEGORY_PRESENTATION } from '../formatting/importPresentation'
import { IMPORT_BATCH_STATUSES, IMPORT_CATEGORIES, type ImportBatchStatus, type ImportCategory } from '../types/import.types'

const ALL = 'all'

export function ImportCategoryFilter({
  value,
  onChange,
  className,
}: {
  value: ImportCategory | ''
  onChange: (category: ImportCategory | '') => void
  className?: string
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as ImportCategory))}>
      <SelectTrigger aria-label="Filter by import type" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All import types</SelectItem>
        {IMPORT_CATEGORIES.map((category) => (
          <SelectItem key={category} value={category}>
            {IMPORT_CATEGORY_PRESENTATION[category].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** One status at a time: the backend's `status` filter takes a single value. */
export function ImportBatchStatusFilter({
  value,
  onChange,
  className,
}: {
  value: ImportBatchStatus | ''
  onChange: (status: ImportBatchStatus | '') => void
  className?: string
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as ImportBatchStatus))}>
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All statuses</SelectItem>
        {IMPORT_BATCH_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {IMPORT_BATCH_STATUS_PRESENTATION[status].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
