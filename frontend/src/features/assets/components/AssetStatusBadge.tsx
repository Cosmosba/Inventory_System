import { StatusBadge } from '@/components/data-display/StatusBadge'
import { ASSET_CONDITION_PRESENTATION, ASSET_STATUS_PRESENTATION } from '../formatting/assetStatusPresentation'
import type { AssetCondition, AssetStatus } from '../types/asset.types'

/** The asset's lifecycle status as a coloured badge. */
export function AssetStatusBadge({ status, className }: { status: AssetStatus; className?: string }) {
  const presentation = ASSET_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}

/** The asset's physical condition as an outlined badge. */
export function AssetConditionBadge({ condition, className }: { condition: AssetCondition; className?: string }) {
  const presentation = ASSET_CONDITION_PRESENTATION[condition]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}
