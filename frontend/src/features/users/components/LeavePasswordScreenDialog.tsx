import type { Blocker } from 'react-router'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'

/** Asks for confirmation when the user tries to navigate away while a temporary password is shown. */
export function LeavePasswordScreenDialog({ blocker }: { blocker: Blocker }) {
  return (
    <ConfirmationDialog
      open={blocker.state === 'blocked'}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset()
      }}
      title="Leave without the temporary password?"
      description="The temporary password will be removed from the screen and cannot be shown again. If you have not shared it yet, stay and copy it first."
      confirmLabel="Leave"
      cancelLabel="Stay on this page"
      destructive
      onConfirm={() => {
        if (blocker.state === 'blocked') blocker.proceed()
      }}
    />
  )
}
