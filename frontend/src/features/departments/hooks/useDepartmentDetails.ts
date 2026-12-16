import { useQuery } from '@tanstack/react-query'
import { getDepartment } from '../api/departmentApi'
import { departmentQueryKeys } from '../api/departmentQueryKeys'

export function useDepartmentDetails(departmentId: string) {
  return useQuery({
    queryKey: departmentQueryKeys.details(departmentId),
    queryFn: ({ signal }) => getDepartment(departmentId, signal),
  })
}
