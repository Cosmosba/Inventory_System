import { useMutation, useQueryClient } from '@tanstack/react-query'
import { invalidateOrganisationData } from '@/features/organisation-lookups'
import { createLocation, updateLocation } from '../api/locationApi'
import { locationQueryKeys } from '../api/locationQueryKeys'
import type { CreateLocationRequest, UpdateLocationRequest } from '../types/location.types'

/** Creates a location. Lists, lookups and related records are refreshed afterwards. */
export function useCreateLocation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateLocationRequest) => createLocation(body),
    onSuccess: (location) => {
      queryClient.setQueryData(locationQueryKeys.details(location.id), location)
      return invalidateOrganisationData(queryClient)
    },
  })
}

/** Updates a location with only the changed fields. */
export function useUpdateLocation(locationId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateLocationRequest) => updateLocation(locationId, body),
    onSuccess: (location) => {
      queryClient.setQueryData(locationQueryKeys.details(location.id), location)
      return invalidateOrganisationData(queryClient)
    },
  })
}
