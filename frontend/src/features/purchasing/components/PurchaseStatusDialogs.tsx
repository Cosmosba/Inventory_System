import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { getErrorMessage } from '@/lib/api/apiError'
import { useCancelPurchase, useConfirmPurchase } from '../hooks/usePurchaseMutations'
import type { Purchase } from '../types/purchase.types'

export type PurchaseStatusAction = 'confirm' | 'cancel' | null

/** Confirms (DRAFT → CONFIRMED) or cancels a purchase after the user agrees. */
export function PurchaseStatusDialogs({
  purchase,
  action,
  onClose,
}: {
  purchase: Purchase
  action: PurchaseStatusAction
  onClose: () => void
}) {
  const confirmMutation = useConfirmPurchase(purchase.id)
  const cancelMutation = useCancelPurchase(purchase.id)
  const [error, setError] = useState<string | null>(null)

  const close = () => {
    setError(null)
    onClose()
  }

  async function run(kind: 'confirm' | 'cancel') {
    setError(null)
    try {
      if (kind === 'confirm') {
        await confirmMutation.mutateAsync()
        toast.success('Purchase confirmed', { description: `${purchase.referenceNumber} can now be received.` })
      } else {
        await cancelMutation.mutateAsync()
        toast.success('Purchase cancelled', { description: purchase.referenceNumber })
      }
      close()
    } catch (caught) {
      setError(getErrorMessage(caught))
    }
  }

  return (
    <>
      <ConfirmationDialog
        open={action === 'confirm'}
        onOpenChange={(open) => (open ? undefined : close())}
        title="Confirm this purchase?"
        description={
          <>
            Confirm <span className="font-medium text-foreground">{purchase.referenceNumber}</span> once it has been
            ordered from {purchase.vendor.name}. Afterwards the reference, vendor, date and lines can no longer be
            changed (only the document reference and notes), and items can be received.
          </>
        }
        confirmLabel="Confirm purchase"
        isPending={confirmMutation.isPending}
        onConfirm={() => void run('confirm')}
      >
        <FormErrorAlert message={action === 'confirm' ? error : null} />
      </ConfirmationDialog>
      <ConfirmationDialog
        open={action === 'cancel'}
        onOpenChange={(open) => (open ? undefined : close())}
        title="Cancel this purchase?"
        description={
          <>
            <span className="font-medium text-foreground">{purchase.referenceNumber}</span> will be marked as cancelled.
            Nothing has been received on it. A cancelled purchase cannot be edited, confirmed or reopened.
          </>
        }
        confirmLabel="Cancel purchase"
        cancelLabel="Keep purchase"
        destructive
        isPending={cancelMutation.isPending}
        onConfirm={() => void run('cancel')}
      >
        <FormErrorAlert message={action === 'cancel' ? error : null} />
      </ConfirmationDialog>
    </>
  )
}
