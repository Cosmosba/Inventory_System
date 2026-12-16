import { useMutation, useQueryClient } from '@tanstack/react-query'
import { invalidateOrganisationData } from '@/features/organisation-lookups'
import { createDepartment, updateDepartment } from '../api/departmentApi'
import { departmentQueryKeys } from '../api/departmentQueryKeys'
import type { CreateDepartmentRequest, UpdateDepartmentRequest } from '../types/department.types'

/** Creates a department. Lists, lookups and related records are refreshed afterwards. */
export function useCreateDepartment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateDepartmentRequest) => createDepartment(body),
    onSuccess: (department) => {
      queryClient.setQueryData(departmentQueryKeys.details(department.id), department)
      return invalidateOrganisationData(queryClient)
    },
  })
}

/** Updates a department with only the changed fields. */
export function useUpdateDepartment(departmentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateDepartmentRequest) => updateDepartment(departmentId, body),
    onSuccess: (department) => {
      queryClient.setQueryData(departmentQueryKeys.details(department.id), department)
      return invalidateOrganisationData(queryClient)
    },
  })
}
