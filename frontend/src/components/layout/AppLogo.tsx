import { Boxes } from 'lucide-react'
import { APP_NAME } from '@/config/appConfig'
import { cn } from '@/lib/utilities/classNames'

interface AppLogoProps {
  /** Show the application name next to the mark. */
  showName?: boolean
  /** `inverse` is for dark/brand-coloured backgrounds (login brand panel). */
  tone?: 'default' | 'inverse'
  className?: string
}

/**
 * Logo placeholder: an icon mark plus the application name. Replace the mark
 * with the organisation's logo when one is supplied.
 */
export function AppLogo({ showName = true, tone = 'default', className }: AppLogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-md',
          tone === 'inverse' ? 'bg-white/15 text-white' : 'bg-primary text-primary-foreground',
        )}
        aria-hidden
      >
        <Boxes className="size-4.5" />
      </span>
      {showName ? (
        <span
          className={cn(
            'text-[0.95rem] font-semibold tracking-tight',
            tone === 'inverse' ? 'text-white' : 'text-foreground',
          )}
        >
          {APP_NAME}
        </span>
      ) : null}
    </span>
  )
}
