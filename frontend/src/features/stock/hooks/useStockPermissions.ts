import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import type { StockMovementKind } from '../types/stock.types'

export interface StockPermissions {
  view: boolean
  createItem: boolean
  updateItem: boolean
  /** May record each kind of movement. Dispose uses the backend's stock.adjust permission. */
  movement: Record<StockMovementKind, boolean>
  /** Category pickers need asset_categories.view. */
  viewCategories: boolean
  /** The recipient pickers of issues and returns. */
  viewEmployees: boolean
  viewDepartments: boolean
}

/** What the user may do with stock, from the permissions the backend enforces on each endpoint. */
export function useStockPermissions(): StockPermissions {
  const { can } = usePermissions()
  const adjust = can(PERMISSIONS.stockAdjust)
  return {
    view: can(PERMISSIONS.stockView),
    createItem: can(PERMISSIONS.stockCreateItem),
    updateItem: can(PERMISSIONS.stockUpdateItem),
    movement: {
      issue: can(PERMISSIONS.stockIssue),
      return: can(PERMISSIONS.stockReturn),
      adjust,
      dispose: adjust,
    },
    viewCategories: can(PERMISSIONS.assetCategoriesView),
    viewEmployees: can(PERMISSIONS.employeesView),
    viewDepartments: can(PERMISSIONS.departmentsView),
  }
}
