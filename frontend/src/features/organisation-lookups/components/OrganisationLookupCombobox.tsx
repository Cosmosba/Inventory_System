import { useState } from 'react'
import { LookupCombobox, type LookupComboboxProps } from '@/components/forms/LookupCombobox'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useOrganisationLookup } from '../hooks/useOrganisationLookup'
import type { OrganisationLookupKind } from '../types/organisationLookup.types'

export type OrganisationLookupComboboxProps = Omit<
  LookupComboboxProps,
  | 'options'
  | 'totalCount'
  | 'searchValue'
  | 'onSearchChange'
  | 'isLoading'
  | 'isError'
  | 'onOpenChange'
  | 'placeholder'
  | 'searchPlaceholder'
> & {
  placeholder?: string
}

const TEXTS: Record<OrganisationLookupKind, { placeholder: string; searchPlaceholder: string; emptyMessage: string }> = {
  departments: {
    placeholder: 'Select a department',
    searchPlaceholder: 'Search by name or code',
    emptyMessage: 'No departments match.',
  },
  locations: {
    placeholder: 'Select a location',
    searchPlaceholder: 'Search by name, building or room',
    emptyMessage: 'No locations match.',
  },
  employees: {
    placeholder: 'Select an employee',
    searchPlaceholder: 'Search by name, email or number',
    emptyMessage: 'No employees match.',
  },
  activeEmployees: {
    placeholder: 'Select an active employee',
    searchPlaceholder: 'Search by name, email or number',
    emptyMessage: 'No active employees match.',
  },
}

/** A LookupCombobox whose options are searched on the backend while it is open. */
function OrganisationLookupCombobox({
  kind,
  placeholder,
  ...props
}: OrganisationLookupComboboxProps & { kind: OrganisationLookupKind }) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useOrganisationLookup(kind, debouncedSearch, isOpen)
  const texts = TEXTS[kind]

  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? texts.placeholder}
      searchPlaceholder={texts.searchPlaceholder}
      emptyMessage={texts.emptyMessage}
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

/** Picks a department by internal id; searches name and code. */
export function DepartmentCombobox(props: OrganisationLookupComboboxProps) {
  return <OrganisationLookupCombobox kind="departments" {...props} />
}

/** Picks a location by internal id; searches name, building and room. */
export function LocationCombobox(props: OrganisationLookupComboboxProps) {
  return <OrganisationLookupCombobox kind="locations" {...props} />
}

/** Picks an employee by internal id; searches name, email, employee number and job title. */
export function EmployeeCombobox(props: OrganisationLookupComboboxProps) {
  return <OrganisationLookupCombobox kind="employees" {...props} />
}

/** Like EmployeeCombobox, but offers only employees with the status Active (e.g. to receive an asset). */
export function ActiveEmployeeCombobox(props: OrganisationLookupComboboxProps) {
  return <OrganisationLookupCombobox kind="activeEmployees" {...props} />
}
