import type { ReactNode } from 'react'
import { RotateCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utilities/classNames'

interface ErrorStateProps {
  title?: string
  message: string
  /** Shows a "Try again" button when provided. */
  onRetry?: () => void
  isRetrying?: boolean
  /** Extra actions next to the retry button. */
  actions?: ReactNode
  size?: 'section' | 'page'
  className?: string
}

/** Something failed to load. Offers a retry when the caller can retry. */
export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  isRetrying = false,
  actions,
  size = 'section',
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-4 px-6 text-center',
        size === 'page' ? 'min-h-svh' : 'py-16',
        className,
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert className="size-5" aria-hidden />
      </div>
      <div className="max-w-md space-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
      {onRetry || actions ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button variant="outline" onClick={onRetry} disabled={isRetrying}>
              <RotateCw className={cn(isRetrying && 'animate-spin')} aria-hidden />
              Try again
            </Button>
          ) : null}
          {actions}
        </div>
      ) : null}
    </div>
  )
}
