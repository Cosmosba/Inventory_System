import { useQuery } from '@tanstack/react-query'
import { fetchEmployeeOption } from '../api/organisationLookupApi'
import { organisationLookupQueryKeys } from '../api/organisationLookupQueryKeys'

/** The label of an employee known only by id (e.g. from a URL filter). Disabled for ''. */
export function useEmployeeOption(employeeId: string) {
  return useQuery({
    queryKey: organisationLookupQueryKeys.employeeOption(employeeId),
    queryFn: ({ signal }) => fetchEmployeeOption(employeeId, signal),
    enabled: employeeId !== '',
    staleTime: 5 * 60_000,
  })
}
