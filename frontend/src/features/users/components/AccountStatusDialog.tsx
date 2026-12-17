import { toast } from 'sonner'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { useChangeUserAccountStatus } from '../hooks/useUserAccountMutations'

interface AccountStatusDialogProps {
  account: { id: string; username: string; isActive: boolean }
  onClose: () => void
}

/**
 * Deactivates an active account or activates a deactivated one
 * (PATCH /api/users/:userId/deactivate | activate). The account is refetched
 * afterwards whatever the outcome, since the backend returns only a message.
 */
export function AccountStatusDialog({ account, onClose }: AccountStatusDialogProps) {
  const activate = !account.isActive
  const mutation = useChangeUserAccountStatus(account.id)

  const errorMessage = mutation.isError
    ? isApiError(mutation.error) && mutation.error.isConnectivityProblem
      ? 'The server did not confirm the change. The account has been reloaded: check its status before trying again.'
      : getErrorMessage(mutation.error)
    : null

  return (
    <ConfirmationDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={activate ? `Activate ${account.username}?` : `Deactivate ${account.username}?`}
      description={
        activate
          ? `${account.username} will be able to sign in again with their existing password. Their roles are unchanged.`
          : `${account.username} will be signed out on every device and will not be able to sign in until the account is activated again. The employee record and anything assigned to the employee are not affected.`
      }
      confirmLabel={activate ? 'Activate account' : 'Deactivate account'}
      destructive={!activate}
      isPending={mutation.isPending}
      onConfirm={() =>
        mutation.mutate(activate, {
          onSuccess: (result) => {
            toast.success(result.message)
            onClose()
          },
        })
      }
    >
      <FormErrorAlert message={errorMessage} />
    </ConfirmationDialog>
  )
}
