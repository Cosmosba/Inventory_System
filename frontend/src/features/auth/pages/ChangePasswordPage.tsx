import { useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'
import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { AuthPageLayout } from '../components/AuthPageLayout'
import { ChangePasswordForm } from '../components/ChangePasswordForm'
import { useCurrentUserSession } from '../hooks/useCurrentUserSession'
import { useLogout } from '../hooks/useLogout'
import { readReturnPath } from '../state/returnPath'

/**
 * Change password. Two situations:
 * - Required: the account has a temporary password (new account or admin
 *   reset). Every other page is blocked until it is changed; the only other
 *   option is to sign out.
 * - Voluntary: opened from the account menu; can be cancelled.
 */
export function ChangePasswordPage() {
  useDocumentTitle('Change password')
  const { data: session } = useCurrentUserSession()
  const navigate = useNavigate()
  const location = useLocation()
  const logoutMutation = useLogout()
  const isRequiredChange = session?.user.mustChangePassword ?? false
  const returnPath = readReturnPath(location.state) ?? ROUTE_PATHS.dashboard

  const handleChanged = () => {
    toast.success('Password changed', {
      description: 'Your other signed-in sessions have been signed out.',
    })
    navigate(returnPath, { replace: true })
  }

  return (
    <AuthPageLayout>
      <div className="space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{isRequiredChange ? 'Choose a new password' : 'Change password'}</h1>
          <p className="text-sm text-muted-foreground">
            {isRequiredChange
              ? 'You signed in with a temporary password. Choose your own password to continue.'
              : `Signed in as ${session?.user.username ?? ''}.`}
          </p>
        </div>
        <ChangePasswordForm
          isRequiredChange={isRequiredChange}
          onChanged={handleChanged}
          onCancel={isRequiredChange ? undefined : () => navigate(returnPath)}
        />
        {isRequiredChange ? (
          <p className="text-center text-sm text-muted-foreground">
            Not you?{' '}
            <Button
              variant="link"
              className="h-auto p-0"
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
            >
              Sign out
            </Button>
          </p>
        ) : null}
      </div>
    </AuthPageLayout>
  )
}
