import { StatusBadge } from '@/components/data-display/StatusBadge'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { cn } from '@/lib/utilities/classNames'
import { PURCHASE_STATUS_PRESENTATION } from '../formatting/purchasePresentation'
import type { ReceivingProgress } from '../rules/purchaseRules'
import type { PurchaseStatus } from '../types/purchase.types'

export function PurchaseStatusBadge({ status }: { status: PurchaseStatus }) {
  const presentation = PURCHASE_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} />
}

/** Units received of units ordered, as a bar with the figures beside it (the figures carry the meaning). */
export function ReceivingProgressBar({
  progress,
  className,
  compact = false,
}: {
  progress: ReceivingProgress
  className?: string
  compact?: boolean
}) {
  const share = progress.ordered > 0 ? progress.received / progress.ordered : 0
  const label = `${formatCount(progress.received)} of ${formatCount(progress.ordered)} received`
  return (
    <div className={cn('min-w-0', className)}>
      <div
        role="progressbar"
        aria-label="Units received"
        aria-valuemin={0}
        aria-valuemax={progress.ordered}
        aria-valuenow={progress.received}
        aria-valuetext={label}
        className={cn('w-full overflow-hidden rounded-full bg-muted', compact ? 'h-1.5' : 'h-2')}
      >
        <div
          className={cn('h-full rounded-full', share >= 1 ? 'bg-emerald-500' : 'bg-sky-500')}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
      <p className={cn('mt-1 text-muted-foreground tabular-nums', compact ? 'text-xs' : 'text-sm')}>{label}</p>
    </div>
  )
}
