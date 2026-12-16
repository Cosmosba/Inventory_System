import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { useAssetPlacementEditability } from '../hooks/useAssetPlacementEditability'
import { useRegisterAsset, useUpdateAsset } from '../hooks/useAssetMutations'
import { toRegisterAssetRequest, toUpdateAssetRequest, type AssetFormValues } from '../schemas/assetFormSchema'
import type { Asset } from '../types/asset.types'
import { AssetForm } from './AssetForm'

interface AssetFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this asset; register a new one when absent. */
  asset?: Asset
  onSaved?: (asset: Asset) => void
}

/** Register or edit an asset in a dialog. */
export function AssetFormDialog({ open, onOpenChange, asset, onSaved }: AssetFormDialogProps) {
  const registerMutation = useRegisterAsset()
  const updateMutation = useUpdateAsset(asset?.id ?? '')
  const placement = useAssetPlacementEditability(asset)
  const isPending = registerMutation.isPending || updateMutation.isPending

  async function save(values: AssetFormValues) {
    let saved: Asset
    if (asset) {
      const changes = toUpdateAssetRequest(asset, values, {
        keepDepartment: !placement.department,
        keepLocation: !placement.location,
      })
      if (Object.keys(changes).length === 0) {
        toast.info('No changes to save.')
        onOpenChange(false)
        return
      }
      saved = await updateMutation.mutateAsync(changes)
      toast.success('Asset updated', { description: `${saved.assetTag} · ${saved.name}` })
    } else {
      saved = await registerMutation.mutateAsync(toRegisterAssetRequest(values))
      toast.success('Asset registered', { description: `Asset tag ${saved.assetTag} · ${saved.name}` })
    }
    onOpenChange(false)
    onSaved?.(saved)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={isPending}
      size="wide"
      title={asset ? 'Edit asset' : 'Register asset'}
      description={
        asset
          ? `Change the details of ${asset.assetTag}. Assignment and lifecycle status have their own actions.`
          : 'New assets are registered with the status Available.'
      }
    >
      <AssetForm
        asset={asset}
        placement={placement}
        onSubmit={save}
        onCancel={() => onOpenChange(false)}
        isPending={isPending}
      />
    </FormDialog>
  )
}
