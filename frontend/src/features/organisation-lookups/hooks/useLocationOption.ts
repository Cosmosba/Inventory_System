import { useQuery } from '@tanstack/react-query'
import { fetchLocationOption } from '../api/organisationLookupApi'
import { organisationLookupQueryKeys } from '../api/organisationLookupQueryKeys'

/** The label of a location known only by id (e.g. from a URL filter). Disabled for ''. */
export function useLocationOption(locationId: string) {
  return useQuery({
    queryKey: organisationLookupQueryKeys.locationOption(locationId),
    queryFn: ({ signal }) => fetchLocationOption(locationId, signal),
    enabled: locationId !== '',
    staleTime: 5 * 60_000,
  })
}
