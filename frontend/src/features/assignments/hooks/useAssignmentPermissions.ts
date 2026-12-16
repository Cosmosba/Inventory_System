import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'

export interface AssignmentPermissions {
  view: boolean
  /** May assign an asset that is already chosen (needs the employee lookup). */
  assignKnownAsset: boolean
  /** May assign and pick the asset too (needs the asset lookup as well). */
  assignAnyAsset: boolean
  return: boolean
  viewAssets: boolean
  viewEmployees: boolean
}

/**
 * What the user may do with assignments. An assignment form needs the
 * pickers it uses, so assigning also requires permission to look up
 * employees (and assets, when the asset is not already chosen).
 */
export function useAssignmentPermissions(): AssignmentPermissions {
  const { can } = usePermissions()
  const assign = can(PERMISSIONS.assignmentsAssign) && can(PERMISSIONS.employeesView)
  return {
    view: can(PERMISSIONS.assignmentsView),
    assignKnownAsset: assign,
    assignAnyAsset: assign && can(PERMISSIONS.assetsView),
    return: can(PERMISSIONS.assignmentsReturn),
    viewAssets: can(PERMISSIONS.assetsView),
    viewEmployees: can(PERMISSIONS.employeesView),
  }
}
