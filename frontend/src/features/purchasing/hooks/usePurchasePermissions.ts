import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'

export interface PurchasePermissions {
  view: boolean
  /** May create a purchase: needs the vendor picker and at least one kind of line picker. */
  create: boolean
  /** May edit a CONFIRMED purchase (document reference and notes only). */
  update: boolean
  /** May edit a DRAFT purchase: every field, so the pickers are needed too. */
  updateDraft: boolean
  confirm: boolean
  cancel: boolean
  receive: boolean
  /** Line pickers: asset categories for asset lines, stock items for stock lines. */
  assetLines: boolean
  stockLines: boolean
  viewVendors: boolean
  createVendor: boolean
  /** Links from a purchase line to the stock item page. */
  viewStock: boolean
  viewAssets: boolean
}

/**
 * What the user may do with purchases, from the permissions the backend
 * enforces on each endpoint. A form is offered only with the pickers it
 * needs, which have their own view permissions.
 */
export function usePurchasePermissions(): PurchasePermissions {
  const { can } = usePermissions()
  const viewVendors = can(PERMISSIONS.vendorsView)
  const assetLines = can(PERMISSIONS.assetCategoriesView)
  const stockLines = can(PERMISSIONS.stockView)
  const pickers = viewVendors && (assetLines || stockLines)
  return {
    view: can(PERMISSIONS.purchasesView),
    create: can(PERMISSIONS.purchasesCreate) && pickers,
    update: can(PERMISSIONS.purchasesUpdate),
    updateDraft: can(PERMISSIONS.purchasesUpdate) && pickers,
    confirm: can(PERMISSIONS.purchasesConfirm),
    cancel: can(PERMISSIONS.purchasesCancel),
    receive: can(PERMISSIONS.purchasesReceive),
    assetLines,
    stockLines,
    viewVendors,
    createVendor: can(PERMISSIONS.vendorsCreate),
    viewStock: stockLines,
    viewAssets: can(PERMISSIONS.assetsView),
  }
}
