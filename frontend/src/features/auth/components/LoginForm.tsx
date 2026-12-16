import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { useLogin } from '../hooks/useLogin'
import { loginSchema, type LoginFormValues } from '../schemas/loginSchema'

/** Turns a failed sign-in into a message that tells the user what to do next. */
function describeLoginError(error: unknown): string {
  if (isApiError(error)) {
    // The backend answers 401 for an unknown user, a wrong password and a
    // deactivated account alike, by design. The message must not say which.
    if (error.status === 401) return 'The username or password is incorrect.'
    if (error.status === 429) return error.message
  }
  return getErrorMessage(error, 'Sign-in failed. Please try again.')
}

/**
 * Username/email + password form. On success the session is loaded and the
 * route guards take the user to their destination (or to the forced
 * password change).
 */
export function LoginForm() {
  const loginMutation = useLogin()
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  })

  const onSubmit = form.handleSubmit((values) => {
    loginMutation.mutate(values, {
      onError: (error) => {
        applyServerFieldErrors(error, form.setError, ['identifier', 'password'])
        form.resetField('password', { keepError: true })
        form.setFocus('password')
      },
    })
  })

  const isSubmitting = loginMutation.isPending

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6" aria-busy={isSubmitting}>
      <FormErrorAlert message={loginMutation.isError ? describeLoginError(loginMutation.error) : null} />
      <FieldGroup className="gap-5">
        <FormTextField
          control={form.control}
          name="identifier"
          label="Username or email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          disabled={isSubmitting}
        />
        <FormTextField
          control={form.control}
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          disabled={isSubmitting}
        />
      </FieldGroup>
      <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
        {isSubmitting ? <Spinner /> : null}
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}
