import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { searchOrganisationOptions } from '../api/organisationLookupApi'
import { organisationLookupQueryKeys } from '../api/organisationLookupQueryKeys'
import type { OrganisationLookupKind } from '../types/organisationLookup.types'

/** Picker options for a (debounced) search. Loads only while `enabled`, i.e. while the picker is open. */
export function useOrganisationLookup(kind: OrganisationLookupKind, search: string, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: organisationLookupQueryKeys.search(kind, normalizedSearch),
    queryFn: ({ signal }) => searchOrganisationOptions(kind, normalizedSearch, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}
