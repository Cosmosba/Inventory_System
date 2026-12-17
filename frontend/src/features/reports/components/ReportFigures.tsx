import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { LoadingState } from '@/components/feedback/LoadingState'
import { getErrorMessage } from '@/lib/api/apiError'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { cn } from '@/lib/utilities/classNames'

/** A titled panel of a report page. */
export function ReportPanel({
  title,
  description,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-label={title} className={cn('rounded-lg border bg-card p-5 shadow-card', className)}>
      <div className="mb-4 space-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

export interface ReportFigure {
  label: string
  value: ReactNode
  hint?: ReactNode
}

/** Headline figures of a report. */
export function ReportFigureGrid({ figures }: { figures: readonly ReportFigure[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
      {figures.map((figure) => (
        <div key={figure.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{figure.label}</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{figure.value}</dd>
          {figure.hint ? <dd className="text-xs text-muted-foreground">{figure.hint}</dd> : null}
        </div>
      ))}
    </dl>
  )
}

export interface BreakdownRow {
  id: string
  label: string
  count: number
  /** Extra text after the count, e.g. a value. */
  detail?: string
  /** The filtered module list behind the row, when the user can open it. */
  to?: string
}

const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })

/**
 * Counts per group as a ranked list: name, bar and count. Every bar is a
 * share of the same whole in one hue; names and counts are text, so the list
 * is its own table view.
 */
export function ReportBreakdownList({ label, rows, total }: { label: string; rows: readonly BreakdownRow[]; total?: number }) {
  // Shares never exceed the whole, even if the stated total is below the rows' sum.
  const whole = Math.max(total ?? 0, rows.reduce((sum, row) => sum + row.count, 0))
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing to show.</p>
  return (
    <ul aria-label={label} className="space-y-3">
      {rows.map((row) => {
        const share = percentFormat.format(whole > 0 ? row.count / whole : 0)
        const width = whole > 0 ? (row.count / whole) * 100 : 0
        return (
          <li key={row.id} title={`${row.label}: ${formatCount(row.count)} (${share})`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              {row.to ? (
                <Link to={row.to} className="min-w-0 truncate text-foreground hover:text-primary hover:underline">
                  {row.label}
                </Link>
              ) : (
                <span className="min-w-0 truncate">{row.label}</span>
              )}
              <span className="shrink-0 font-medium tabular-nums">
                {formatCount(row.count)}
                {row.detail ? <span className="ml-2 font-normal text-muted-foreground">{row.detail}</span> : null}
                <span className="sr-only"> ({share})</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-primary/10" aria-hidden>
              {row.count > 0 ? <div className="h-2 rounded-full bg-primary" style={{ width: `max(${width}%, 0.5rem)` }} /> : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** Loading and error states of a report read; renders children once data is there. */
export function ReportDataState<TData>({
  query,
  children,
}: {
  query: { data: TData | undefined; error: unknown; isPending: boolean; isError: boolean; isFetching: boolean; refetch: () => unknown }
  children: (data: TData) => ReactNode
}) {
  if (query.data !== undefined) {
    return <div className={cn('space-y-6 transition-opacity', query.isFetching && 'opacity-60')} aria-busy={query.isFetching || undefined}>{children(query.data)}</div>
  }
  if (query.isError) {
    return (
      <ErrorState
        title="The report could not be loaded"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
        isRetrying={query.isFetching}
        className="rounded-lg border bg-card"
      />
    )
  }
  return <LoadingState label="Loading the report…" className="rounded-lg border bg-card" />
}
