import { useState } from 'react'
import { LookupCombobox } from '@/components/forms/LookupCombobox'
import type { OrganisationLookupComboboxProps } from '@/features/organisation-lookups'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useAssetCategoryLookup, useAssetCategoryOption } from '../hooks/useAssetCategoryLookup'

/** Picks a serialized asset category by internal id; searches the backend while open. */
export function AssetCategoryCombobox({ placeholder, ...props }: OrganisationLookupComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useAssetCategoryLookup(debouncedSearch, isOpen)

  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? 'Select a category'}
      searchPlaceholder="Search categories"
      emptyMessage="No asset categories match."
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

interface AssetCategoryFilterComboboxProps {
  /** The filtered category's id from the URL; '' for all categories. */
  value: string
  onChange: (categoryId: string) => void
  className?: string
}

/** List filter by category; the category's name is loaded by id so a filter from a link is labelled too. */
export function AssetCategoryFilterCombobox({ value, onChange, className }: AssetCategoryFilterComboboxProps) {
  const selected = useAssetCategoryOption(value)
  return (
    <AssetCategoryCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All categories"
      noneLabel="All categories"
      aria-label="Filter by category"
      className={className}
    />
  )
}
