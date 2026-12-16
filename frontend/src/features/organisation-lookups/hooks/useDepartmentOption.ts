import { useQuery } from '@tanstack/react-query'
import { fetchDepartmentOption } from '../api/organisationLookupApi'
import { organisationLookupQueryKeys } from '../api/organisationLookupQueryKeys'

/** The label of a department known only by id (e.g. from a URL filter). Disabled for ''. */
export function useDepartmentOption(departmentId: string) {
  return useQuery({
    queryKey: organisationLookupQueryKeys.departmentOption(departmentId),
    queryFn: ({ signal }) => fetchDepartmentOption(departmentId, signal),
    enabled: departmentId !== '',
    staleTime: 5 * 60_000,
  })
}
