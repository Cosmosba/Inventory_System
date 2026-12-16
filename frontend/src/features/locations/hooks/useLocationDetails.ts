import { useQuery } from '@tanstack/react-query'
import { getLocation } from '../api/locationApi'
import { locationQueryKeys } from '../api/locationQueryKeys'

export function useLocationDetails(locationId: string) {
  return useQuery({
    queryKey: locationQueryKeys.details(locationId),
    queryFn: ({ signal }) => getLocation(locationId, signal),
  })
}
