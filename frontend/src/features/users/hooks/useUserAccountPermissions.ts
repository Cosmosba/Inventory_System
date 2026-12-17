import { useMemo } from 'react'
import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'

export interface UserAccountPermissions {
  view: boolean
  /** users.create, plus employees.view to choose the employee and check that it has no account yet. */
  create: boolean
  /** users.create alone, to explain why creating is not offered when employees.view is missing. */
  createWithoutEmployeeAccess: boolean
  resetPassword: boolean
  activate: boolean
  deactivate: boolean
}

/** The account actions the signed-in user may perform, each guarded by its own backend permission. */
export function useUserAccountPermissions(): UserAccountPermissions {
  const { can } = usePermissions()
  return useMemo(() => {
    const canCreate = can(PERMISSIONS.usersCreate)
    const canViewEmployees = can(PERMISSIONS.employeesView)
    return {
      view: can(PERMISSIONS.usersView),
      create: canCreate && canViewEmployees,
      createWithoutEmployeeAccess: canCreate && !canViewEmployees,
      resetPassword: can(PERMISSIONS.usersResetPassword),
      activate: can(PERMISSIONS.usersActivate),
      deactivate: can(PERMISSIONS.usersDeactivate),
    }
  }, [can])
}
