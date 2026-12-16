import type { AssetActionKind } from '../hooks/useAssetActionPermissions'
import type { Asset } from '../types/asset.types'
import { AssetFormDialog } from './AssetFormDialog'
import { AssetLifecycleDialog } from './AssetLifecycleDialog'

export type AssetActionState = { kind: AssetActionKind; asset: Asset } | null

/** The dialog of the asset action in progress (edit, retire or dispose), if any. */
export function AssetActionDialogs({ action, onClose }: { action: AssetActionState; onClose: () => void }) {
  if (!action) return null
  const onOpenChange = (open: boolean) => {
    if (!open) onClose()
  }
  if (action.kind === 'edit') {
    return <AssetFormDialog open onOpenChange={onOpenChange} asset={action.asset} />
  }
  return <AssetLifecycleDialog open onOpenChange={onOpenChange} asset={action.asset} action={action.kind} />
}
