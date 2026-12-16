import { NavLink } from 'react-router'
import { cn } from '@/lib/utilities/classNames'
import type { NavigationSection } from './layout.types'

interface SidebarNavigationProps {
  sections: readonly NavigationSection[]
  /** Called after a link is chosen (used to close the mobile drawer). */
  onNavigate?: () => void
}

/** Grouped sidebar links. Sections with no visible items are not rendered. */
export function SidebarNavigation({ sections, onNavigate }: SidebarNavigationProps) {
  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-5 px-3 py-4">
      {sections
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <div key={section.id} className="flex flex-col gap-1">
            <h2 className="px-2.5 pb-1 text-[0.7rem] font-semibold tracking-wider text-muted-foreground uppercase">
              {section.label}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => (
                <li key={item.id}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm font-medium text-sidebar-foreground transition-colors outline-none',
                        'hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50',
                        isActive &&
                          'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={cn(
                            'absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-sidebar-primary transition-opacity',
                            isActive ? 'opacity-100' : 'opacity-0',
                          )}
                          aria-hidden
                        />
                        <item.icon
                          className={cn(
                            'size-4 shrink-0',
                            isActive ? 'text-sidebar-primary' : 'text-muted-foreground group-hover:text-foreground',
                          )}
                          aria-hidden
                        />
                        <span className="truncate">{item.label}</span>
                        {item.isPlanned ? (
                          <span className="ml-auto rounded-sm border border-border px-1.5 py-px text-[0.65rem] font-medium text-muted-foreground">
                            Planned
                          </span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </nav>
  )
}
