import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utilities/classNames'

interface DateRangeFilterProps {
  from: string
  to: string
  onChange: (key: 'from' | 'to', value: string) => void
  /** Accessible names of the two inputs, e.g. "Uploaded from" / "Uploaded to". */
  fromLabel: string
  toLabel: string
  className?: string
}

/** An inclusive date range of two date inputs (YYYY-MM-DD). Clearing an input removes that bound. */
export function DateRangeFilter({ from, to, onChange, fromLabel, toLabel, className }: DateRangeFilterProps) {
  return (
    <div className={cn('flex w-full items-center gap-2 sm:w-auto', className)}>
      <Input
        type="date"
        aria-label={fromLabel}
        value={from}
        max={to || undefined}
        onChange={(event) => onChange('from', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
      <span className="text-sm text-muted-foreground" aria-hidden>
        –
      </span>
      <Input
        type="date"
        aria-label={toLabel}
        value={to}
        min={from || undefined}
        onChange={(event) => onChange('to', event.target.value)}
        className="min-w-0 flex-1 bg-background sm:w-40"
      />
    </div>
  )
}
