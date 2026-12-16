import { useEffect, useState } from 'react'

/** Default delay for search-as-you-type: long enough to skip intermediate keystrokes. */
export const SEARCH_DEBOUNCE_MS = 300

/**
 * Returns `value` once it has stopped changing for `delayMs`. Used to avoid
 * sending a request on every keystroke.
 */
export function useDebouncedValue<TValue>(value: TValue, delayMs: number = SEARCH_DEBOUNCE_MS): TValue {
  const [debouncedValue, setDebouncedValue] = useState(value)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedValue(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])

  return debouncedValue
}
