import { useState } from 'react'
import { LookupCombobox } from '@/components/forms/LookupCombobox'
import type { OrganisationLookupComboboxProps } from '@/features/organisation-lookups'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useVendorLookup, useVendorOption } from '../hooks/usePurchaseQueries'

type VendorComboboxProps = OrganisationLookupComboboxProps & {
  /** Lists only active vendors: the backend accepts no other on a purchase. */
  activeOnly: boolean
}

/** Picks a vendor by internal id; searches the backend (name, contact, email) while open. */
export function VendorCombobox({ placeholder, activeOnly, ...props }: VendorComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useVendorLookup(debouncedSearch, activeOnly, isOpen)
  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? 'Select a vendor'}
      searchPlaceholder="Search by name, contact or email"
      emptyMessage={activeOnly ? 'No active vendors match.' : 'No vendors match.'}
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

/** Register filter by vendor (active or not); the name is loaded by id so a filter from a link is labelled too. */
export function VendorFilterCombobox({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (vendorId: string) => void
  className?: string
}) {
  const selected = useVendorOption(value)
  return (
    <VendorCombobox
      activeOnly={false}
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All vendors"
      noneLabel="All vendors"
      aria-label="Filter by vendor"
      className={className}
    />
  )
}
