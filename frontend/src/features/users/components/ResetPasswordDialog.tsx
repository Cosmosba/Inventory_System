import { useEffect } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { getErrorMessage } from '@/lib/api/apiError'
import { useResetUserPassword } from '../hooks/useUserAccountMutations'
import { useTemporaryPasswordLeaveGuard } from '../hooks/useTemporaryPasswordLeaveGuard'
import { isUncertainWriteResult } from '../rules/userAccountRules'
import { LeavePasswordScreenDialog } from './LeavePasswordScreenDialog'
import { TemporaryPasswordPanel } from './TemporaryPasswordPanel'

interface ResetPasswordDialogProps {
  account: { id: string; username: string }
  /** Called when the dialog closes; the parent unmounts it, discarding any password shown. */
  onClose: () => void
}

/**
 * Resets an account's password (POST /api/users/:userId/reset-password) after
 * confirmation, then shows the new temporary password once. The password is
 * discarded when the dialog closes: the mutation is reset and, being
 * unobserved with gcTime 0, dropped from the mutation cache.
 */
export function ResetPasswordDialog({ account, onClose }: ResetPasswordDialogProps) {
  const mutation = useResetUserPassword(account.id)
  const { reset: resetMutation } = mutation
  const temporaryPassword = mutation.data?.temporaryPassword
  const { blocker, allowNavigation } = useTemporaryPasswordLeaveGuard(temporaryPassword !== undefined)

  // Discard the result if the dialog is removed by anything other than "Done" (e.g. the page unmounts).
  useEffect(() => () => resetMutation(), [resetMutation])

  function close() {
    allowNavigation()
    resetMutation()
    onClose()
  }

  const uncertain = mutation.isError && isUncertainWriteResult(mutation.error)

  return (
    <>
      <AlertDialog
        open
        onOpenChange={(open) => {
          // While the password is shown, only the explicit "Done" button closes the dialog.
          if (!open && !mutation.isPending && temporaryPassword === undefined) close()
        }}
      >
        <AlertDialogContent
          className="data-[size=default]:sm:max-w-xl"
          onEscapeKeyDown={(event) => {
            if (temporaryPassword !== undefined) event.preventDefault()
          }}
        >
          {temporaryPassword !== undefined ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Password reset</AlertDialogTitle>
                <AlertDialogDescription>
                  {account.username} has been signed out everywhere and must choose a new password at the next sign-in.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <TemporaryPasswordPanel password={temporaryPassword} accountLabel={account.username} />
              <AlertDialogFooter>
                <Button onClick={close}>Done</Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset password for {account.username}?</AlertDialogTitle>
                <AlertDialogDescription>
                  A new temporary password replaces the current one. {account.username} is signed out on every device
                  and must choose a new password at the next sign-in. The new password is shown to you once.
                </AlertDialogDescription>
              </AlertDialogHeader>
              {uncertain ? (
                <Alert className="border-amber-200 bg-amber-50 text-amber-950">
                  <TriangleAlert aria-hidden />
                  <AlertTitle>The result of the reset is unknown</AlertTitle>
                  <AlertDescription className="text-amber-950">
                    The server did not confirm the reset, so the password may or may not have been changed. If it was,
                    its temporary password is lost. Check the account&apos;s activity after closing this dialog, or
                    reset again to issue a new temporary password.
                  </AlertDescription>
                </Alert>
              ) : (
                <FormErrorAlert message={mutation.isError ? getErrorMessage(mutation.error) : null} />
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
                <Button
                  variant="destructive"
                  className="bg-destructive text-white hover:bg-destructive/90"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate()}
                >
                  {mutation.isPending ? <Spinner /> : null}
                  {uncertain ? 'Reset again' : 'Reset password'}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <LeavePasswordScreenDialog blocker={blocker} />
    </>
  )
}
