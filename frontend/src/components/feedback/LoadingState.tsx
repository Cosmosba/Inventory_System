import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utilities/classNames'

interface LoadingStateProps {
  label?: string
  /** `page` fills the viewport (used before the session is known); `section` fits inside a page. */
  size?: 'section' | 'page'
  className?: string
}

/** A spinner with a visible label, announced politely to screen readers. */
export function LoadingState({ label = 'Loading…', size = 'section', className }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-center justify-center gap-3 text-muted-foreground',
        size === 'page' ? 'min-h-svh' : 'py-16',
        className,
      )}
    >
      <Spinner className="size-6 text-primary" />
      <p className="text-sm">{label}</p>
    </div>
  )
}
