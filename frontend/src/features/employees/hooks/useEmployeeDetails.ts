import { useQuery } from '@tanstack/react-query'
import { getEmployee } from '../api/employeeApi'
import { employeeQueryKeys } from '../api/employeeQueryKeys'

/** One employee with its department history and linked user account. Pass `enabled: false` to wait for an id. */
export function useEmployeeDetails(employeeId: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: employeeQueryKeys.details(employeeId),
    queryFn: ({ signal }) => getEmployee(employeeId, signal),
    enabled: options.enabled ?? true,
  })
}
