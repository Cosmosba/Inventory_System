import { useState } from 'react'
import { LookupCombobox, type LookupOption } from '@/components/forms/LookupCombobox'
import type { OrganisationLookupComboboxProps } from '@/features/organisation-lookups'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useMaintenanceUserLookup } from '../hooks/useMaintenanceQueries'

/**
 * Picks the user account responsible for a record (active accounts only).
 * The user list needs users.view; callers show it only with that permission.
 */
export function MaintenanceUserCombobox({
  placeholder,
  selectedOption,
  ...props
}: OrganisationLookupComboboxProps & { selectedOption?: LookupOption | null }) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useMaintenanceUserLookup(debouncedSearch, isOpen)

  return (
    <LookupCombobox
      {...props}
      selectedOption={selectedOption}
      placeholder={placeholder ?? 'Nobody'}
      noneLabel="Nobody"
      searchPlaceholder="Search by username or name"
      emptyMessage="No active user accounts match."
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
