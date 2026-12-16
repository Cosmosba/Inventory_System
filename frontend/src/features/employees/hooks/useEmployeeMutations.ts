import { useMutation, useQueryClient } from '@tanstack/react-query'
import { invalidateOrganisationData } from '@/features/organisation-lookups'
import {
  changeEmployeeStatus,
  createEmployee,
  transferEmployee,
  updateEmployee,
} from '../api/employeeApi'
import { employeeQueryKeys } from '../api/employeeQueryKeys'
import type {
  ChangeEmployeeStatusRequest,
  CreateEmployeeRequest,
  EmployeeDetails,
  TransferEmployeeRequest,
  UpdateEmployeeRequest,
} from '../types/employee.types'

/**
 * Employee mutations. Each one refreshes the organisation data afterwards:
 * employees appear in department managers, counts and the pickers.
 */

function useStoreAndRefresh() {
  const queryClient = useQueryClient()
  return (employee: EmployeeDetails) => {
    queryClient.setQueryData(employeeQueryKeys.details(employee.id), employee)
    return invalidateOrganisationData(queryClient)
  }
}

export function useCreateEmployee() {
  const storeAndRefresh = useStoreAndRefresh()
  return useMutation({
    mutationFn: (body: CreateEmployeeRequest) => createEmployee(body),
    onSuccess: storeAndRefresh,
  })
}

/** Updates an employee with only the changed fields. */
export function useUpdateEmployee(employeeId: string) {
  const storeAndRefresh = useStoreAndRefresh()
  return useMutation({
    mutationFn: (body: UpdateEmployeeRequest) => updateEmployee(employeeId, body),
    onSuccess: storeAndRefresh,
  })
}

export function useChangeEmployeeStatus(employeeId: string) {
  const storeAndRefresh = useStoreAndRefresh()
  return useMutation({
    mutationFn: (body: ChangeEmployeeStatusRequest) => changeEmployeeStatus(employeeId, body),
    onSuccess: storeAndRefresh,
  })
}

/** Records a transfer. The employee is refetched rather than stored: the response lacks the new history entry. */
export function useTransferEmployee(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: TransferEmployeeRequest) => transferEmployee(employeeId, body),
    onSuccess: () => invalidateOrganisationData(queryClient),
  })
}
