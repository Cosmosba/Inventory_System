import type { ReactNode } from 'react'
import { cn } from '@/lib/utilities/classNames'

export interface DetailListItem {
  label: string
  /** null, undefined or '' shows the item's `emptyText`. */
  value: ReactNode
  emptyText?: string
  /** Lets a long value (e.g. a note) span the full width. */
  fullWidth?: boolean
}

interface DetailListProps {
  items: readonly DetailListItem[]
  columns?: 1 | 2 | 3
  className?: string
}

const COLUMN_CLASSES = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3' } as const

/** Label/value pairs for a record's details page, as an accessible description list. */
export function DetailList({ items, columns = 2, className }: DetailListProps) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-5', COLUMN_CLASSES[columns], className)}>
      {items.map((item) => {
        const isEmpty = item.value === null || item.value === undefined || item.value === ''
        return (
          <div key={item.label} className={cn('min-w-0', item.fullWidth && 'sm:col-span-full')}>
            <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
            <dd className="mt-1 text-sm break-words text-foreground">
              {isEmpty ? <span className="text-muted-foreground">{item.emptyText ?? 'Not recorded'}</span> : item.value}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
