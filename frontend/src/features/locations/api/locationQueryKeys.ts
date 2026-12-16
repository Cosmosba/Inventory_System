import { ORGANISATION_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { LocationListParams } from '../types/location.types'

export const locationQueryKeys = {
  all: ORGANISATION_QUERY_ROOTS.locations,
  lists: () => [...ORGANISATION_QUERY_ROOTS.locations, 'list'] as const,
  list: (params: LocationListParams) => [...ORGANISATION_QUERY_ROOTS.locations, 'list', params] as const,
  details: (locationId: string) => [...ORGANISATION_QUERY_ROOTS.locations, 'details', locationId] as const,
}
