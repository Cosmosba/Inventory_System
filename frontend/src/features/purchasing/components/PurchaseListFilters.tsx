import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { PURCHASE_SORT_OPTIONS, PURCHASE_STATUS_PRESENTATION } from '../formatting/purchasePresentation'
import { PURCHASE_STATUSES, type PurchaseSortField, type PurchaseStatus } from '../types/purchase.types'

const ALL = 'all'

export function PurchaseStatusFilter({
  value,
  onChange,
  className,
}: {
  value: PurchaseStatus | ''
  onChange: (status: PurchaseStatus | '') => void
  className?: string
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as PurchaseStatus))}>
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All statuses</SelectItem>
        {PURCHASE_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {PURCHASE_STATUS_PRESENTATION[status].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function PurchaseSortSelect({
  sortBy,
  sortOrder,
  onChange,
  className,
}: {
  sortBy: PurchaseSortField
  sortOrder: 'asc' | 'desc'
  onChange: (sort: { sortBy: PurchaseSortField; sortOrder: 'asc' | 'desc' }) => void
  className?: string
}) {
  const current = `${sortBy}:${sortOrder}`
  const known = PURCHASE_SORT_OPTIONS.some((option) => option.value === current)
  return (
    <Select
      value={known ? current : undefined}
      onValueChange={(next) => {
        const option = PURCHASE_SORT_OPTIONS.find((entry) => entry.value === next)
        if (option) onChange({ sortBy: option.sortBy, sortOrder: option.sortOrder })
      }}
    >
      <SelectTrigger aria-label="Sort by" className={cn('w-full bg-background', className)}>
        <SelectValue placeholder="Sort" />
      </SelectTrigger>
      <SelectContent>
        {PURCHASE_SORT_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Purchase date range (inclusive). A date is applied once complete; clearing an input removes it. */
export function PurchaseDateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string
  to: string
  onChange: (key: 'dateFrom' | 'dateTo', value: string) => void
}) {
  return (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <Input
        type="date"
        aria-label="Purchased from"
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
        aria-label="Purchased to"
        value={to}
        min={from || undefined}
        onChange={(event) => onChange('dateTo', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
    </div>
  )
}
