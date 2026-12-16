import { useId, useState, type KeyboardEvent, type Ref } from 'react'
import { Check, ChevronsUpDown, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utilities/classNames'

/** One choice in a lookup: the record's internal id as `value`, a readable `label`. */
export interface LookupOption {
  value: string
  label: string
  /** Secondary text that tells similar records apart (e.g. an email address or code). */
  description?: string
}

export interface LookupComboboxProps {
  /** The selected record's id; '' when nothing is selected. */
  value: string
  onSelect: (option: LookupOption | null) => void
  /** The option for `value` when it is not among the loaded options (e.g. the record's current relation). */
  selectedOption?: LookupOption | null
  /** Options for the current search, loaded by the caller from the API. */
  options: readonly LookupOption[]
  /** How many records match the search in total; used to hint that the list is truncated. */
  totalCount?: number
  searchValue: string
  onSearchChange: (search: string) => void
  isLoading?: boolean
  isError?: boolean
  placeholder: string
  searchPlaceholder: string
  emptyMessage?: string
  /** When set, a first entry with this label clears the selection. */
  noneLabel?: string
  id?: string
  disabled?: boolean
  triggerRef?: Ref<HTMLButtonElement>
  onBlur?: () => void
  /** Lets the caller load options only while the list is open. */
  onOpenChange?: (open: boolean) => void
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  'aria-label'?: string
  className?: string
}

const NONE_VALUE = ''

/**
 * A searchable single-choice selector for records loaded from the API
 * (departments, locations, employees). The search text is reported to the
 * caller, which queries the backend; nothing is filtered on the client.
 * The selection is always the record's internal id, never its name.
 */
export function LookupCombobox({
  value,
  onSelect,
  selectedOption,
  options,
  totalCount,
  searchValue,
  onSearchChange,
  isLoading = false,
  isError = false,
  placeholder,
  searchPlaceholder,
  emptyMessage = 'No matches found.',
  noneLabel,
  id,
  disabled,
  triggerRef,
  onBlur,
  onOpenChange,
  className,
  ...ariaProps
}: LookupComboboxProps) {
  const listboxId = useId()
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [lastSelected, setLastSelected] = useState<LookupOption | null>(null)

  const entries: LookupOption[] = noneLabel ? [{ value: NONE_VALUE, label: noneLabel }, ...options] : [...options]
  const displayed =
    value === NONE_VALUE
      ? null
      : (options.find((option) => option.value === value) ??
        (lastSelected?.value === value ? lastSelected : null) ??
        (selectedOption?.value === value ? selectedOption : null))
  const safeActiveIndex = Math.min(activeIndex, Math.max(entries.length - 1, 0))
  const optionId = (index: number) => `${listboxId}-option-${index}`

  function changeOpen(open: boolean) {
    setIsOpen(open)
    onOpenChange?.(open)
    if (!open) {
      onSearchChange('')
      onBlur?.()
    }
    setActiveIndex(0)
  }

  function select(option: LookupOption) {
    if (option.value === NONE_VALUE) {
      onSelect(null)
    } else {
      setLastSelected(option)
      onSelect(option)
    }
    changeOpen(false)
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (entries.length === 0) return
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex((safeActiveIndex + 1) % entries.length)
        break
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex((safeActiveIndex - 1 + entries.length) % entries.length)
        break
      case 'Home':
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        event.preventDefault()
        setActiveIndex(entries.length - 1)
        break
      case 'Enter': {
        event.preventDefault()
        const entry = entries[safeActiveIndex]
        if (entry && !isLoading) select(entry)
        break
      }
    }
  }

  const isTruncated = totalCount !== undefined && totalCount > options.length

  return (
    <Popover open={isOpen} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          disabled={disabled}
          className={cn(
            'h-9 w-full justify-between bg-background px-2.5 font-normal aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20',
            className,
          )}
          {...ariaProps}
        >
          <span className={cn('truncate', !displayed && 'text-muted-foreground')}>
            {displayed ? displayed.label : value ? 'Selected record' : placeholder}
          </span>
          <ChevronsUpDown className="text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 gap-0 p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={entries.length > 0 ? optionId(safeActiveIndex) : undefined}
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={searchValue}
            onChange={(event) => {
              onSearchChange(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleSearchKeyDown}
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {isLoading ? <Spinner className="size-4 shrink-0 text-muted-foreground" /> : null}
        </div>
        <ul id={listboxId} role="listbox" aria-busy={isLoading || undefined} className="max-h-64 overflow-y-auto p-1">
          {entries.map((entry, index) => {
            const isSelected = entry.value === value
            return (
              <li
                key={entry.value || 'none'}
                id={optionId(index)}
                role="option"
                aria-selected={isSelected}
                onMouseMove={() => setActiveIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(entry)}
                className={cn(
                  'flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm',
                  index === safeActiveIndex && 'bg-accent text-accent-foreground',
                  entry.value === NONE_VALUE && 'text-muted-foreground',
                )}
              >
                <Check className={cn('mt-0.5 size-4 shrink-0 text-primary', !isSelected && 'invisible')} aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate">{entry.label}</span>
                  {entry.description ? (
                    <span className="block truncate text-xs text-muted-foreground">{entry.description}</span>
                  ) : null}
                </span>
              </li>
            )
          })}
        </ul>
        {isError ? (
          <p role="alert" className="border-t px-3 py-2 text-xs text-destructive">
            The options could not be loaded. Close and try again.
          </p>
        ) : !isLoading && options.length === 0 ? (
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">{emptyMessage}</p>
        ) : isTruncated ? (
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            Showing {options.length} of {totalCount}. Type to narrow the results.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
