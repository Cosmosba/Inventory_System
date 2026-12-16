import type { ReactNode } from 'react'

export interface DashboardFigure {
  label: string
  value: ReactNode
  hint?: ReactNode
}

/** Labelled figures in a compact grid, e.g. "Low stock · 4". */
export function DashboardFigureList({ figures, columns = 2 }: { figures: readonly DashboardFigure[]; columns?: 1 | 2 }) {
  return (
    <dl className={columns === 2 ? 'grid grid-cols-2 gap-x-4 gap-y-4' : 'grid gap-y-4'}>
      {figures.map((figure) => (
        <div key={figure.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{figure.label}</dt>
          <dd className="mt-0.5 text-xl font-semibold">{figure.value}</dd>
          {figure.hint ? <dd className="text-xs text-muted-foreground">{figure.hint}</dd> : null}
        </div>
      ))}
    </dl>
  )
}
