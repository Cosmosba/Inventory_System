import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listEmployees } from '../api/employeeApi'
import { employeeQueryKeys } from '../api/employeeQueryKeys'
import type { EmployeeListParams } from '../types/employee.types'

/** One page of employees. The previous page stays visible while the next one loads. */
export function useEmployeeList(params: EmployeeListParams) {
  return useQuery({
    queryKey: employeeQueryKeys.list(params),
    queryFn: ({ signal }) => listEmployees(params, signal),
    placeholderData: keepPreviousData,
  })
}
