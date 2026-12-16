import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { getErrorMessage } from '@/lib/api/apiError'
import { useDisposeAsset, useRetireAsset } from '../hooks/useAssetMutations'
import type { Asset } from '../types/asset.types'

export type AssetLifecycleAction = 'retire' | 'dispose'

const TEXTS: Record<
  AssetLifecycleAction,
  { title: string; confirmLabel: string; success: string; consequence: (asset: Asset) => string }
> = {
  retire: {
    title: 'Retire this asset?',
    confirmLabel: 'Retire asset',
    success: 'Asset retired',
    consequence: () =>
      'A retired asset is withdrawn from use: it can no longer be edited or assigned. It can still be disposed of later.',
  },
  dispose: {
    title: 'Dispose of this asset?',
    confirmLabel: 'Dispose of asset',
    success: 'Asset disposed',
    consequence: (asset) =>
      `${asset.status === 'RETIRED' ? 'The asset is retired. ' : ''}A disposed asset is permanently removed from use and can no longer be edited, assigned or retired. This cannot be undone here.`,
  },
}

interface AssetLifecycleDialogProps {
  asset: Asset
  action: AssetLifecycleAction
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Confirms retiring or disposing of an asset (PATCH /api/assets/:id/retire or
 * /dispose). The record is kept; only its status changes. The backend
 * rejects the change (409) if the asset was assigned or sent for maintenance
 * in the meantime, and the message is shown here.
 */
export function AssetLifecycleDialog({ asset, action, open, onOpenChange }: AssetLifecycleDialogProps) {
  const retireMutation = useRetireAsset(asset.id)
  const disposeMutation = useDisposeAsset(asset.id)
  const mutation = action === 'retire' ? retireMutation : disposeMutation
  const [error, setError] = useState<string | null>(null)
  const texts = TEXTS[action]

  async function confirm() {
    setError(null)
    try {
      const updated = await mutation.mutateAsync()
      toast.success(texts.success, { description: `${updated.assetTag} · ${updated.name}` })
      onOpenChange(false)
    } catch (caught) {
      setError(getErrorMessage(caught))
    }
  }

  return (
    <ConfirmationDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null)
        onOpenChange(next)
      }}
      title={texts.title}
      description={
        <span className="flex flex-col gap-3">
          <span>
            <span className="font-medium text-foreground">{asset.assetTag}</span> · {asset.name}
          </span>
          <span>{texts.consequence(asset)}</span>
        </span>
      }
      confirmLabel={texts.confirmLabel}
      destructive
      isPending={mutation.isPending}
      onConfirm={() => void confirm()}
    >
      <FormErrorAlert message={error} />
    </ConfirmationDialog>
  )
}
