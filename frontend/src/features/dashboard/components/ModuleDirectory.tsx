import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/badge'
import type { ModuleSection } from '@/config/moduleRegistry'

interface ModuleDirectoryProps {
  /** Sections already filtered to what the user may open. */
  sections: readonly ModuleSection[]
}

/**
 * The modules this user can open, grouped as in the sidebar, each marked
 * Available or Planned so it is clear which parts of the system are in use.
 */
export function ModuleDirectory({ sections }: ModuleDirectoryProps) {
  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`module-section-${section.id}`} className="space-y-3">
          <h2 id={`module-section-${section.id}`} className="text-sm font-semibold text-muted-foreground">
            {section.label}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {section.modules.map((entry) => (
              <li key={entry.id}>
                <Link
                  to={entry.path}
                  className="group flex h-full items-start gap-3 rounded-lg border bg-card p-4 shadow-card transition-colors outline-none hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
                    <entry.icon className="size-4.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{entry.label}</span>
                      {entry.status === 'planned' ? (
                        <Badge variant="outline" className="text-muted-foreground">
                          Planned
                        </Badge>
                      ) : (
                        <Badge className="bg-success/10 text-success">Available</Badge>
                      )}
                    </span>
                    <span className="block text-sm text-muted-foreground">{entry.description}</span>
                  </span>
                  <ArrowRight
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
