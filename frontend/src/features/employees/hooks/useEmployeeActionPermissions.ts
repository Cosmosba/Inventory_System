import { useMemo } from 'react'
import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import type { EmployeeActionKind } from '../components/EmployeeActionDialogs'

/**
 * The employee actions the signed-in user may perform, each guarded by its
 * own backend permission. A transfer also needs departments.view, to choose
 * the new department.
 */
export function useEmployeeActionPermissions(): Record<EmployeeActionKind, boolean> {
  const { can } = usePermissions()
  return useMemo(
    () => ({
      edit: can(PERMISSIONS.employeesUpdate),
      status: can(PERMISSIONS.employeesChangeStatus),
      transfer: can(PERMISSIONS.employeesTransfer) && can(PERMISSIONS.departmentsView),
    }),
    [can],
  )
}
