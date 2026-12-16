import { Link } from 'react-router'
import { formatCount, formatShare } from '../formatting/dashboardFormatting'

export interface DistributionRow {
  id: string
  label: string
  count: number
  /** The filtered list behind the row; only when the user can open it. */
  to?: string
}

interface DashboardDistributionListProps {
  /** Accessible name of the list, e.g. "Assets by status". */
  label: string
  rows: readonly DistributionRow[]
  /** The whole the bars are shares of (e.g. all registered assets). */
  total: number
  /** Rows past this are folded into one "Other" row. */
  maxRows?: number
  otherLabel?: (folded: number) => string
}

/**
 * A ranked or ordered breakdown: a name, a bar and a count per row. Each bar
 * is the row's share of the same whole, in one hue, so rows compare on one
 * baseline. The names and counts are text, so the list is its own table view;
 * each row's share is in its tooltip and accessible name.
 */
export function DashboardDistributionList({
  label,
  rows,
  total,
  maxRows,
  otherLabel = (folded) => `Other (${folded})`,
}: DashboardDistributionListProps) {
  let shown = rows
  if (maxRows !== undefined && rows.length > maxRows) {
    const kept = rows.slice(0, maxRows - 1)
    const folded = rows.slice(maxRows - 1)
    shown = [
      ...kept,
      { id: '__other', label: otherLabel(folded.length), count: folded.reduce((sum, row) => sum + row.count, 0) },
    ]
  }
  return (
    <ul aria-label={label} className="space-y-3">
      {shown.map((row) => {
        const share = formatShare(row.count, total)
        const width = total > 0 ? (row.count / total) * 100 : 0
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
                <span className="sr-only"> ({share})</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-primary/10" aria-hidden>
              {row.count > 0 ? (
                <div className="h-2 rounded-full bg-primary" style={{ width: `max(${width}%, 0.5rem)` }} />
              ) : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
