import type { ReactNode } from 'react'
import { cn } from '@/lib/utilities/classNames'

interface PageHeaderProps {
  title: string
  description?: ReactNode
  /** Page-level actions, e.g. "Register asset". Wraps below the title on small screens. */
  actions?: ReactNode
  className?: string
}

/** The heading block at the top of every page: the page's single <h1>. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between', className)}>
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
        {description ? <p className="max-w-3xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
