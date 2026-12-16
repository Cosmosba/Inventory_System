import type { LucideIcon } from 'lucide-react'

/** One sidebar link. Built by the app layer from the module registry. */
export interface NavigationItem {
  id: string
  label: string
  path: string
  icon: LucideIcon
  /** The module exists in navigation but is not built yet; shown with a "Planned" marker. */
  isPlanned: boolean
}

export interface NavigationSection {
  id: string
  label: string
  items: readonly NavigationItem[]
}

/** One breadcrumb step. The last entry is the current page and is not a link. */
export interface BreadcrumbEntry {
  label: string
  path?: string
}
