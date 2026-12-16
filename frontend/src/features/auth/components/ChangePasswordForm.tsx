import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { useChangePassword } from '../hooks/useChangePassword'
import {
  PASSWORD_MIN_LENGTH,
  changePasswordSchema,
  type ChangePasswordFormValues,
} from '../schemas/changePasswordSchema'

/**
 * Backend messages for this endpoint that belong to a specific field
 * (server/src/controllers/authController.ts). They arrive as a 400 without a
 * field name, so they are matched by text.
 */
const FIELD_LEVEL_SERVER_MESSAGES: Record<string, keyof ChangePasswordFormValues> = {
  'Current password is incorrect': 'currentPassword',
  'New password must differ from the current password': 'newPassword',
}

interface ChangePasswordFormProps {
  /** True when the account must change its temporary password before continuing. */
  isRequiredChange: boolean
  onChanged: () => void
  onCancel?: () => void
}

export function ChangePasswordForm({ isRequiredChange, onChanged, onCancel }: ChangePasswordFormProps) {
  const changePasswordMutation = useChangePassword()
  const form = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  const onSubmit = form.handleSubmit((values) => {
    changePasswordMutation.mutate(values, {
      onSuccess: onChanged,
      onError: (error) => {
        if (applyServerFieldErrors(error, form.setError, ['currentPassword', 'newPassword', 'confirmPassword'])) return
        if (!isApiError(error) || error.status !== 400) return
        const field = FIELD_LEVEL_SERVER_MESSAGES[error.message]
        if (field) {
          form.setError(field, { type: 'server', message: `${error.message}.` })
          form.setFocus(field)
        }
      },
    })
  })

  const error = changePasswordMutation.error
  const isFieldError =
    isApiError(error) && (Boolean(error.fieldErrors) || error.message in FIELD_LEVEL_SERVER_MESSAGES)
  const isSubmitting = changePasswordMutation.isPending

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6" aria-busy={isSubmitting}>
      <FormErrorAlert
        message={changePasswordMutation.isError && !isFieldError ? getErrorMessage(error, 'The password could not be changed.') : null}
      />
      <FieldGroup className="gap-5">
        <FormTextField
          control={form.control}
          name="currentPassword"
          label={isRequiredChange ? 'Temporary password' : 'Current password'}
          description={isRequiredChange ? 'The password your administrator gave you.' : undefined}
          type="password"
          autoComplete="current-password"
          autoFocus
          disabled={isSubmitting}
        />
        <FormTextField
          control={form.control}
          name="newPassword"
          label="New password"
          description={`At least ${PASSWORD_MIN_LENGTH} characters, different from the current password.`}
          type="password"
          autoComplete="new-password"
          disabled={isSubmitting}
        />
        <FormTextField
          control={form.control}
          name="confirmPassword"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          disabled={isSubmitting}
        />
      </FieldGroup>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" className={onCancel ? undefined : 'h-10 w-full'} disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? 'Saving…' : isRequiredChange ? 'Set new password' : 'Change password'}
        </Button>
      </div>
    </form>
  )
}
