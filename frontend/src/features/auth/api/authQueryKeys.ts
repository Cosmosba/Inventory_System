/** TanStack Query keys owned by the auth feature. */
export const authQueryKeys = {
  all: ['auth'] as const,
  currentUserSession: ['auth', 'current-user-session'] as const,
}

/**
 * Mutation meta flag: a 401 from this mutation is an expected answer (wrong
 * credentials), not an expired session, so the global session-expiry handler
 * must ignore it.
 */
export const EXPECTED_UNAUTHENTICATED_META = { expectsUnauthenticated: true } as const

export function isExpectedUnauthenticated(meta: Record<string, unknown> | undefined): boolean {
  return meta?.expectsUnauthenticated === true
}
