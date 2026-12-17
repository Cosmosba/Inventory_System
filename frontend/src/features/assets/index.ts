/**
 * Public entry point of the asset feature: the asset register and details
 * pages, and the asset presentation other features show (badges, labels,
 * types). Assignment and return belong to the assignments feature, which
 * builds on this one; this feature never imports it.
 */
export { AssetListPage } from './pages/AssetListPage'
export { AssetDetailsPage } from './pages/AssetDetailsPage'
export { AssetConditionBadge, AssetStatusBadge } from './components/AssetStatusBadge'
export { AssetTagValue } from './components/AssetTagValue'
export { AssetFormDialog } from './components/AssetFormDialog'
export { AssetCategoryCombobox, AssetCategoryFilterCombobox } from './components/AssetCategoryCombobox'
export { AssetCombobox, AssetFilterCombobox } from './components/AssetLookupCombobox'
export {
  ASSET_CONDITION_PRESENTATION,
  ASSET_STATUS_PRESENTATION,
  getAssetConditionLabel,
  getAssetStatusLabel,
} from './formatting/assetStatusPresentation'
export { ASSET_CONDITIONS, ASSET_STATUSES, type AssetCondition, type AssetDetails, type AssetStatus } from './types/asset.types'
export type { AssetAssignmentSectionRenderer, AssetMaintenanceSectionRenderer } from './types/assetDetailsExtension.types'
