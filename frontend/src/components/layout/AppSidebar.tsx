import { Link } from 'react-router'
import { AppLogo } from './AppLogo'
import type { NavigationSection } from './layout.types'
import { SidebarNavigation } from './SidebarNavigation'

interface AppSidebarProps {
  sections: readonly NavigationSection[]
  homePath: string
  onNavigate?: () => void
}

/** Sidebar content: brand, then navigation. Used in the desktop rail and the mobile drawer. */
export function AppSidebar({ sections, homePath, onNavigate }: AppSidebarProps) {
  return (
    <div className="flex h-full flex-col bg-sidebar">
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-5">
        <Link to={homePath} onClick={onNavigate} className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <AppLogo />
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <SidebarNavigation sections={sections} onNavigate={onNavigate} />
      </div>
    </div>
  )
}
