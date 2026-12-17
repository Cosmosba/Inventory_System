import { useCallback, useEffect, useRef } from 'react'
import { useBlocker, type Blocker } from 'react-router'

/**
 * While a temporary password is on screen, asks before the user leaves:
 * in-app navigation (links, Back) is held by a router blocker so the screen
 * can ask for confirmation, and closing or reloading the tab triggers the
 * browser's own "leave site?" prompt. The password itself is never involved.
 *
 * `allowNavigation()` lets the next navigation through, for the screen's own
 * "Done" action.
 */
export function useTemporaryPasswordLeaveGuard(active: boolean): {
  blocker: Blocker
  allowNavigation: () => void
} {
  const allowedRef = useRef(false)
  const activeRef = useRef(active)
  useEffect(() => {
    activeRef.current = active
    if (active) allowedRef.current = false
  }, [active])

  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        activeRef.current && !allowedRef.current && currentLocation.pathname !== nextLocation.pathname,
      [],
    ),
  )

  useEffect(() => {
    if (!active) return undefined
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Older browsers need returnValue set to show the prompt.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])

  const allowNavigation = useCallback(() => {
    allowedRef.current = true
  }, [])

  return { blocker, allowNavigation }
}
