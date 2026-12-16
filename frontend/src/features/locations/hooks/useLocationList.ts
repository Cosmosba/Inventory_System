import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listLocations } from '../api/locationApi'
import { locationQueryKeys } from '../api/locationQueryKeys'
import type { LocationListParams } from '../types/location.types'

/** One page of locations. The previous page stays visible while the next one loads. */
export function useLocationList(params: LocationListParams) {
  return useQuery({
    queryKey: locationQueryKeys.list(params),
    queryFn: ({ signal }) => listLocations(params, signal),
    placeholderData: keepPreviousData,
  })
}
