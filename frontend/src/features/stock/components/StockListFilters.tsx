import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { STOCK_MOVEMENT_TYPE_PRESENTATION } from '../formatting/stockPresentation'
import { STOCK_MOVEMENT_TYPES, type StockMovementType } from '../types/stock.types'

const ALL = 'all'

/** The register's low-stock filter (the backend's lowStock parameter). */
export function StockLevelFilter({
  lowStock,
  onChange,
  className,
}: {
  lowStock: boolean
  onChange: (lowStock: boolean) => void
  className?: string
}) {
  return (
    <Select value={lowStock ? 'low' : ALL} onValueChange={(next) => onChange(next === 'low')}>
      <SelectTrigger aria-label="Filter by stock level" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All stock levels</SelectItem>
        <SelectItem value="low">Low stock (at or below minimum)</SelectItem>
      </SelectContent>
    </Select>
  )
}

export function StockMovementTypeFilter({
  value,
  onChange,
  className,
}: {
  value: StockMovementType | ''
  onChange: (type: StockMovementType | '') => void
  className?: string
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : (next as StockMovementType))}>
      <SelectTrigger aria-label="Filter by movement type" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All movement types</SelectItem>
        {STOCK_MOVEMENT_TYPES.map((type) => (
          <SelectItem key={type} value={type}>
            {STOCK_MOVEMENT_TYPE_PRESENTATION[type].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** The backend orders movements by date only. */
export function StockMovementSortSelect({
  value,
  onChange,
  className,
}: {
  value: 'asc' | 'desc'
  onChange: (order: 'asc' | 'desc') => void
  className?: string
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next === 'asc' ? 'asc' : 'desc')}>
      <SelectTrigger aria-label="Sort by" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="desc">Newest first</SelectItem>
        <SelectItem value="asc">Oldest first</SelectItem>
      </SelectContent>
    </Select>
  )
}

/** Movement date range (inclusive). A date is applied once complete; clearing an input removes it. */
export function StockMovementDateRangeFilter({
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
        aria-label="Movements from"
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
        aria-label="Movements to"
        value={to}
        min={from || undefined}
        onChange={(event) => onChange('dateTo', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
    </div>
  )
}
