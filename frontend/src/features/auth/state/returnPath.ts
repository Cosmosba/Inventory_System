import type { Location } from 'react-router'
import { ROUTE_PATHS } from '@/config/routePaths'

/**
 * Where to send the user after signing in or changing their password: the
 * page they originally asked for. Carried in router location state (in
 * memory), never in the URL or browser storage.
 */
export interface ReturnPathState {
  from?: Pick<Location, 'pathname' | 'search' | 'hash'>
}

const NON_RETURNABLE_PATHS: readonly string[] = [ROUTE_PATHS.login, ROUTE_PATHS.changePassword]

export function createReturnPathState(location: Pick<Location, 'pathname' | 'search' | 'hash'>): ReturnPathState {
  return { from: { pathname: location.pathname, search: location.search, hash: location.hash } }
}

/** The stored destination, or null. Only same-app paths are accepted. */
export function readReturnPath(state: unknown): string | null {
  const from = (state as ReturnPathState | null)?.from
  if (!from || typeof from.pathname !== 'string') return null
  if (!from.pathname.startsWith('/') || from.pathname.startsWith('//')) return null
  if (NON_RETURNABLE_PATHS.includes(from.pathname)) return null
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`
}
