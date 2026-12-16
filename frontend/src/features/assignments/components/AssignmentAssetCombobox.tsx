import { useState } from 'react'
import { LookupCombobox } from '@/components/forms/LookupCombobox'
import type { OrganisationLookupComboboxProps } from '@/features/organisation-lookups'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useAssignmentAssetLookup, useAssignmentAssetOption } from '../hooks/useAssignmentAssetLookup'

type AssetComboboxProps = OrganisationLookupComboboxProps & {
  /** Offer only assets that can be assigned (status Available). */
  availableOnly: boolean
}

/** Picks an asset by internal id; searches tag, name, serial number, manufacturer and model on the backend. */
export function AssignmentAssetCombobox({ availableOnly, placeholder, ...props }: AssetComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useAssignmentAssetLookup(debouncedSearch, availableOnly, isOpen)

  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? (availableOnly ? 'Select an available asset' : 'Select an asset')}
      searchPlaceholder="Search by tag, name or serial number"
      emptyMessage={availableOnly ? 'No available assets match.' : 'No assets match.'}
      options={lookup.data?.options ?? []}
      totalCount={lookup.data?.total}
      searchValue={search}
      onSearchChange={setSearch}
      isLoading={isOpen && (lookup.isFetching || search.trim() !== debouncedSearch.trim())}
      isError={lookup.isError}
      onOpenChange={setIsOpen}
    />
  )
}

interface AssignmentAssetFilterProps {
  /** The filtered asset's id from the URL; '' for all assets. */
  value: string
  onChange: (assetId: string) => void
  className?: string
}

/** List filter by asset (any status); the asset is labelled by id so a filter from a link is shown too. */
export function AssignmentAssetFilterCombobox({ value, onChange, className }: AssignmentAssetFilterProps) {
  const selected = useAssignmentAssetOption(value)
  return (
    <AssignmentAssetCombobox
      availableOnly={false}
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All assets"
      noneLabel="All assets"
      aria-label="Filter by asset"
      className={className}
    />
  )
}
