import { useMatches } from 'react-router'
import type { BreadcrumbEntry } from '@/components/layout/layout.types'

/**
 * Metadata attached to routes through React Router's `handle`, read by the
 * shell for the header breadcrumbs and the browser tab title.
 */
export interface AppRouteHandle {
  /** Page title: a breadcrumb, and the tab title when it is the deepest one. */
  title: string
  /** Navigation section the page belongs to (e.g. "Inventory"); shown as the first breadcrumb. */
  section?: string
}

function isAppRouteHandle(handle: unknown): handle is AppRouteHandle {
  return typeof handle === 'object' && handle !== null && typeof (handle as { title?: unknown }).title === 'string'
}

export interface RouteMetadata {
  title: string | undefined
  breadcrumbs: BreadcrumbEntry[]
}

interface MatchWithHandle {
  pathname: string
  handle: unknown
}

/**
 * Breadcrumbs from every matched route that declares a title: the section
 * first, then each titled route from the outermost in, so a nested page such
 * as a record's details reads "Organisation › Departments › Department
 * details". Every entry but the last links to its route.
 */
export function buildRouteMetadata(matches: readonly MatchWithHandle[]): RouteMetadata {
  const titled = matches.flatMap((match) =>
    isAppRouteHandle(match.handle) ? [{ pathname: match.pathname, handle: match.handle }] : [],
  )
  if (titled.length === 0) return { title: undefined, breadcrumbs: [] }

  const section = titled.find((entry) => entry.handle.section)?.handle.section
  const breadcrumbs: BreadcrumbEntry[] = section ? [{ label: section }] : []
  titled.forEach((entry, index) => {
    const isCurrent = index === titled.length - 1
    breadcrumbs.push(isCurrent ? { label: entry.handle.title } : { label: entry.handle.title, path: entry.pathname })
  })
  return { title: titled[titled.length - 1]?.handle.title, breadcrumbs }
}

/** Title and breadcrumbs of the current route. */
export function useRouteMetadata(): RouteMetadata {
  return buildRouteMetadata(useMatches())
}
