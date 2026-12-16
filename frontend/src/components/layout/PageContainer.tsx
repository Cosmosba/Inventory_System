import type { ReactNode } from 'react'
import { cn } from '@/lib/utilities/classNames'

interface PageContainerProps {
  children: ReactNode
  /** `wide` for data-heavy pages (tables); `default` for forms and overviews. */
  width?: 'default' | 'wide'
  className?: string
}

/** Consistent page width and spacing for every page inside the shell. */
export function PageContainer({ children, width = 'default', className }: PageContainerProps) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
        width === 'wide' ? 'max-w-[96rem]' : 'max-w-6xl',
        className,
      )}
    >
      {children}
    </div>
  )
}
