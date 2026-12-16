import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FieldGroup } from '@/components/ui/field'
import { usePermissions } from '@/features/auth'
import { DepartmentCombobox } from '@/features/organisation-lookups'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  LOCATION_BUILDING_MAX_LENGTH,
  LOCATION_FORM_FIELDS,
  LOCATION_NAME_MAX_LENGTH,
  LOCATION_ROOM_MAX_LENGTH,
  getLocationFormDefaults,
  locationFormSchema,
  type LocationFormValues,
} from '../schemas/locationFormSchema'
import type { Location } from '../types/location.types'

interface LocationFormProps {
  /** The location being edited; absent when creating. */
  location?: Location
  /** Saves the values; a rejected promise (ApiError) is shown on the form. */
  onSubmit: (values: LocationFormValues) => Promise<void>
  onCancel: () => void
  isPending: boolean
}

export function LocationForm({ location, onSubmit, onCancel, isPending }: LocationFormProps) {
  const { can } = usePermissions()
  const canPickDepartment = can(PERMISSIONS.departmentsView)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<LocationFormValues>({
    resolver: zodResolver(locationFormSchema),
    defaultValues: getLocationFormDefaults(location),
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, LOCATION_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  const currentDepartment = location?.department
    ? { value: location.department.id, label: location.department.name }
    : null

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <FieldGroup>
        <FormTextField
          control={form.control}
          name="name"
          label="Name"
          description="How people refer to the place, e.g. “Head Office – Server Room”."
          autoComplete="off"
          maxLength={LOCATION_NAME_MAX_LENGTH}
          disabled={isPending}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <FormTextField
            control={form.control}
            name="building"
            label="Building"
            optional
            autoComplete="off"
            maxLength={LOCATION_BUILDING_MAX_LENGTH}
            disabled={isPending}
          />
          <FormTextField
            control={form.control}
            name="room"
            label="Room"
            optional
            autoComplete="off"
            maxLength={LOCATION_ROOM_MAX_LENGTH}
            disabled={isPending}
          />
        </div>
        {canPickDepartment ? (
          <FormControlField
            control={form.control}
            name="departmentId"
            label="Department"
            optional
            description="The department that uses or is responsible for this location."
            render={({ id, field, invalid, describedBy }) => (
              <DepartmentCombobox
                id={id}
                value={field.value}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                selectedOption={currentDepartment}
                noneLabel="No department"
                placeholder="No department"
                disabled={isPending}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        ) : location?.department ? (
          <p className="text-sm text-muted-foreground">
            Department: {location.department.name}. Changing it requires permission to view departments.
          </p>
        ) : null}
      </FieldGroup>
      <FormDialogFooter
        submitLabel={location ? 'Save changes' : 'Create location'}
        isPending={isPending}
        onCancel={onCancel}
        submitDisabled={Boolean(location) && !form.formState.isDirty}
      />
    </form>
  )
}
