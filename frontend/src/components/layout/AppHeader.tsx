import type { ReactNode } from 'react'
import { Menu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BreadcrumbEntry } from './layout.types'
import { PageBreadcrumbs } from './PageBreadcrumbs'

interface AppHeaderProps {
  breadcrumbs: readonly BreadcrumbEntry[]
  /** Right-hand side, typically the account menu. */
  accountMenu: ReactNode
  onOpenNavigation: () => void
}

/** Top bar of the authenticated shell: navigation toggle (small screens), breadcrumbs, account menu. */
export function AppHeader({ breadcrumbs, accountMenu, onOpenNavigation }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6">
      <Button
        variant="ghost"
        size="icon-sm"
        className="-ml-1 lg:hidden"
        onClick={onOpenNavigation}
        aria-label="Open navigation"
      >
        <Menu aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">
        <PageBreadcrumbs entries={breadcrumbs} />
      </div>
      <div className="flex shrink-0 items-center gap-2">{accountMenu}</div>
    </header>
  )
}
