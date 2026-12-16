import { useState, type ReactNode } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { AppHeader } from './AppHeader'
import { AppSidebar } from './AppSidebar'
import type { BreadcrumbEntry, NavigationSection } from './layout.types'

interface AppShellProps {
  navigationSections: readonly NavigationSection[]
  homePath: string
  breadcrumbs: readonly BreadcrumbEntry[]
  accountMenu: ReactNode
  /** The current page. */
  children: ReactNode
}

/**
 * The authenticated application frame: a fixed sidebar on large screens, a
 * slide-in drawer below that, a sticky header and the page content. It knows
 * nothing about authentication or permissions; the app layer passes in what
 * to show.
 */
export function AppShell({ navigationSections, homePath, breadcrumbs, accountMenu, children }: AppShellProps) {
  const [isNavigationOpen, setIsNavigationOpen] = useState(false)
  const closeNavigation = () => setIsNavigationOpen(false)

  return (
    <div className="min-h-svh bg-canvas">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-raised focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to main content
      </a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-sidebar-border lg:block">
        <AppSidebar sections={navigationSections} homePath={homePath} />
      </aside>

      <Sheet open={isNavigationOpen} onOpenChange={setIsNavigationOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] gap-0 p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Main navigation of the application</SheetDescription>
          <AppSidebar sections={navigationSections} homePath={homePath} onNavigate={closeNavigation} />
        </SheetContent>
      </Sheet>

      <div className="flex min-h-svh flex-col lg:pl-64">
        <AppHeader
          breadcrumbs={breadcrumbs}
          accountMenu={accountMenu}
          onOpenNavigation={() => setIsNavigationOpen(true)}
        />
        <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
      </div>
    </div>
  )
}
