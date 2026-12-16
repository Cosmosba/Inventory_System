import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listDepartments } from '../api/departmentApi'
import { departmentQueryKeys } from '../api/departmentQueryKeys'
import type { DepartmentListParams } from '../types/department.types'

/** One page of departments. The previous page stays visible while the next one loads. */
export function useDepartmentList(params: DepartmentListParams) {
  return useQuery({
    queryKey: departmentQueryKeys.list(params),
    queryFn: ({ signal }) => listDepartments(params, signal),
    placeholderData: keepPreviousData,
  })
}
