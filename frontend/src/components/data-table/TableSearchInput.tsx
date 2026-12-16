import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SEARCH_DEBOUNCE_MS } from '@/hooks/useDebouncedValue'
import { cn } from '@/lib/utilities/classNames'

interface TableSearchInputProps {
  /** The applied search (e.g. from the URL). */
  value: string
  /** Called with the trimmed text once typing pauses, on Enter, or with '' when cleared. */
  onSearchChange: (search: string) => void
  /** Visible placeholder and accessible name, e.g. "Search departments". */
  label: string
  /** The backend's limit for the search parameter. */
  maxLength?: number
  className?: string
}

/**
 * Search box for server-side list search. It keeps the typed text locally and
 * reports it after a short pause, so the list is not re-requested on every
 * keystroke.
 */
export function TableSearchInput({ value, onSearchChange, label, maxLength = 200, className }: TableSearchInputProps) {
  const [text, setText] = useState(value)
  const [appliedValue, setAppliedValue] = useState(value)
  const timerRef = useRef<number | undefined>(undefined)

  // The applied search changed from outside (e.g. "Clear filters" or browser
  // navigation): show it, unless it is what the user has already typed.
  if (value !== appliedValue) {
    setAppliedValue(value)
    if (value !== text.trim()) setText(value)
  }

  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  function apply(next: string) {
    window.clearTimeout(timerRef.current)
    onSearchChange(next.trim())
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value
    setText(next)
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => onSearchChange(next.trim()), SEARCH_DEBOUNCE_MS)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      apply(text)
    } else if (event.key === 'Escape' && text) {
      event.preventDefault()
      setText('')
      apply('')
    }
  }

  return (
    <div className={cn('relative w-full sm:max-w-xs', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        type="search"
        value={text}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={label}
        aria-label={label}
        maxLength={maxLength}
        className="pr-9 pl-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => {
            setText('')
            apply('')
          }}
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground"
        >
          <X aria-hidden />
        </Button>
      ) : null}
    </div>
  )
}
