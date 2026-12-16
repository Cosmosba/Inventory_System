import { cn } from '@/lib/utilities/classNames'

/** Colours of one badge value: the badge itself and its leading dot. */
export interface StatusBadgeTone {
  badgeClassName: string
  dotClassName: string
}

interface StatusBadgeProps {
  label: string
  tone: StatusBadgeTone
  className?: string
}

/**
 * A rounded badge with a coloured dot for an enum value (a status, a
 * condition). The label is always shown, so colour is never the only cue.
 */
export function StatusBadge({ label, tone, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
        tone.badgeClassName,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', tone.dotClassName)} aria-hidden />
      {label}
    </span>
  )
}
