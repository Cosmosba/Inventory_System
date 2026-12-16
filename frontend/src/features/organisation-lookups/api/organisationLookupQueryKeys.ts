import type { OrganisationLookupKind } from '../types/organisationLookup.types'
import { ORGANISATION_QUERY_ROOTS } from './organisationQueryRoots'

export const organisationLookupQueryKeys = {
  all: ORGANISATION_QUERY_ROOTS.lookups,
  search: (kind: OrganisationLookupKind, search: string) =>
    [...ORGANISATION_QUERY_ROOTS.lookups, kind, 'search', search] as const,
  departmentOption: (departmentId: string) =>
    [...ORGANISATION_QUERY_ROOTS.lookups, 'departments', 'option', departmentId] as const,
  employeeOption: (employeeId: string) =>
    [...ORGANISATION_QUERY_ROOTS.lookups, 'employees', 'option', employeeId] as const,
  locationOption: (locationId: string) =>
    [...ORGANISATION_QUERY_ROOTS.lookups, 'locations', 'option', locationId] as const,
}
