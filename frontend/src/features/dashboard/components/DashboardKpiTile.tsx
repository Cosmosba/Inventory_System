import type { LucideIcon } from 'lucide-react'
import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/utilities/classNames'

interface DashboardKpiTileProps {
  label: string
  value: string
  description?: ReactNode
  icon: LucideIcon
  /** The list behind the figure; only when the user can open it. */
  to?: string
}

/** One headline figure. The whole tile links to its list when `to` is given. */
export function DashboardKpiTile({ label, value, description, icon: Icon, to }: DashboardKpiTileProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-1 text-3xl font-semibold tracking-tight">{value}</p>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      {to ? (
        <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">
          View
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      ) : null}
    </>
  )
  const className = 'flex h-full flex-col rounded-xl border bg-card p-5 shadow-card'
  return (
    <li>
      {to ? (
        <Link
          to={to}
          aria-label={`${label}: ${value}. View`}
          className={cn(
            className,
            'group transition-colors outline-none hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50',
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  )
}
