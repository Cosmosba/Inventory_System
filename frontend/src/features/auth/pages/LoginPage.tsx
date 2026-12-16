import { useDocumentTitle } from '@/hooks/useDocumentTitle'
import { AuthPageLayout } from '../components/AuthPageLayout'
import { LoginForm } from '../components/LoginForm'
import { SignOutReasonNotice } from '../components/SignOutReasonNotice'
import { useSignOutReason } from '../state/signOutReasonStore'

/**
 * Sign-in page. Redirecting after a successful sign-in is done by the route
 * guard (RedirectIfAuthenticated), which returns the user to the page they
 * originally requested.
 */
export function LoginPage() {
  useDocumentTitle('Sign in')
  const signOutReason = useSignOutReason()

  return (
    <AuthPageLayout>
      <div className="space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Sign in</h1>
          <p className="text-sm text-muted-foreground">Use the account issued to you by your system administrator.</p>
        </div>
        <SignOutReasonNotice reason={signOutReason} />
        <LoginForm />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Forgotten your password? Ask an administrator to reset it. You will be asked to choose a new one when you
          next sign in.
        </p>
      </div>
    </AuthPageLayout>
  )
}
