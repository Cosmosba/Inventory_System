import type { LookupOption } from '@/components/forms/LookupCombobox'

/** The record types that can be picked with an organisation lookup. */
export type OrganisationLookupKind = 'departments' | 'locations' | 'employees' | 'activeEmployees'

/** One page of lookup options for a search. */
export interface OrganisationLookupResult {
  options: LookupOption[]
  /** Number of records matching the search, which may exceed the options returned. */
  total: number
}
