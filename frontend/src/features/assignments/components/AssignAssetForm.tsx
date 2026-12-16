import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type UseFormSetError } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { FieldGroup } from '@/components/ui/field'
import { AssetTagValue } from '@/features/assets'
import { usePermissions } from '@/features/auth'
import { ActiveEmployeeCombobox, LocationCombobox } from '@/features/organisation-lookups'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  ASSIGN_ASSET_FORM_FIELDS,
  ASSIGNMENT_NOTES_MAX_LENGTH,
  assignAssetFormSchema,
  getAssignAssetFormDefaults,
  type AssignAssetFormValues,
} from '../schemas/assignAssetFormSchema'
import { AssignmentAssetCombobox } from './AssignmentAssetCombobox'

/** The asset being assigned when it is already known (e.g. from its details page). */
export interface AssignableAsset {
  id: string
  assetTag: string
  name: string
}

/**
 * The backend reports an employee who is not active with 422 and an asset
 * that is no longer available with 409, without field details. They are
 * shown on the matching field when that field is on the form.
 */
function applyEligibilityError(
  error: unknown,
  setError: UseFormSetError<AssignAssetFormValues>,
  assetIsFixed: boolean,
): boolean {
  if (!isApiError(error)) return false
  if (error.status === 422 && /employee/i.test(error.message)) {
    setError('employeeId', { type: 'server', message: error.message })
    return true
  }
  if (error.status === 409 && !assetIsFixed) {
    setError('assetId', { type: 'server', message: `${error.message} Choose another asset.` })
    return true
  }
  return false
}

interface AssignAssetFormProps {
  asset?: AssignableAsset
  onSubmit: (values: AssignAssetFormValues) => Promise<void>
  onCancel: () => void
  isPending: boolean
}

export function AssignAssetForm({ asset, onSubmit, onCancel, isPending }: AssignAssetFormProps) {
  const { can } = usePermissions()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<AssignAssetFormValues>({
    resolver: zodResolver(assignAssetFormSchema),
    defaultValues: getAssignAssetFormDefaults(asset?.id),
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (applyEligibilityError(error, form.setError, asset !== undefined)) return
      if (!applyServerFieldErrors(error, form.setError, ASSIGN_ASSET_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <FieldGroup>
        {asset ? (
          <div className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">Asset: </span>
            <AssetTagValue assetTag={asset.assetTag} className="font-medium" /> · {asset.name}
          </div>
        ) : (
          <FormControlField
            control={form.control}
            name="assetId"
            label="Asset"
            description="Only available assets can be assigned."
            render={({ id, field, invalid, describedBy }) => (
              <AssignmentAssetCombobox
                availableOnly
                id={id}
                value={field.value}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                disabled={isPending}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        )}
        <FormControlField
          control={form.control}
          name="employeeId"
          label="Employee"
          description="Assets are assigned to an active employee. Their current department is recorded with the assignment."
          render={({ id, field, invalid, describedBy }) => (
            <ActiveEmployeeCombobox
              id={id}
              value={field.value}
              onSelect={(option) => field.onChange(option?.value ?? '')}
              onBlur={field.onBlur}
              triggerRef={field.ref}
              disabled={isPending}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
            />
          )}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          {can(PERMISSIONS.locationsView) ? (
            <FormControlField
              control={form.control}
              name="locationId"
              label="Location"
              optional
              description="Where the asset is kept while assigned."
              render={({ id, field, invalid, describedBy }) => (
                <LocationCombobox
                  id={id}
                  value={field.value}
                  onSelect={(option) => field.onChange(option?.value ?? '')}
                  onBlur={field.onBlur}
                  triggerRef={field.ref}
                  noneLabel="No location"
                  placeholder="No location"
                  disabled={isPending}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                />
              )}
            />
          ) : null}
          <FormTextField
            control={form.control}
            name="expectedReturnDate"
            label="Expected return date"
            type="date"
            optional
            description="Leave blank for an open-ended assignment."
            disabled={isPending}
          />
        </div>
        <FormTextareaField
          control={form.control}
          name="notes"
          label="Notes"
          optional
          rows={3}
          maxLength={ASSIGNMENT_NOTES_MAX_LENGTH}
          disabled={isPending}
        />
      </FieldGroup>
      <FormDialogFooter submitLabel="Assign asset" isPending={isPending} onCancel={onCancel} />
    </form>
  )
}
