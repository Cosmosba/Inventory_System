import { useQuery } from '@tanstack/react-query'
import { getEmployee } from '../api/employeeApi'
import { employeeQueryKeys } from '../api/employeeQueryKeys'

export function useEmployeeDetails(employeeId: string) {
  return useQuery({
    queryKey: employeeQueryKeys.details(employeeId),
    queryFn: ({ signal }) => getEmployee(employeeId, signal),
  })
}
