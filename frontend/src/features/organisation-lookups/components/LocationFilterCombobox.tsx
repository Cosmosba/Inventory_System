import { useLocationOption } from '../hooks/useLocationOption'
import { LocationCombobox } from './OrganisationLookupCombobox'

interface LocationFilterComboboxProps {
  /** The filtered location's id from the URL; '' for all locations. */
  value: string
  onChange: (locationId: string) => void
  className?: string
}

/**
 * List filter by location. The location's name is loaded by id, so a filter
 * that arrives through a link (e.g. ?locationId=…) is labelled too.
 */
export function LocationFilterCombobox({ value, onChange, className }: LocationFilterComboboxProps) {
  const selected = useLocationOption(value)
  return (
    <LocationCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All locations"
      noneLabel="All locations"
      aria-label="Filter by location"
      className={className}
    />
  )
}
