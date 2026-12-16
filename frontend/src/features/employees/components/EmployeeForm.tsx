import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FieldGroup } from '@/components/ui/field'
import { usePermissions } from '@/features/auth'
import { DepartmentCombobox, LocationCombobox } from '@/features/organisation-lookups'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  EMPLOYEE_FIELD_LIMITS,
  EMPLOYEE_FORM_FIELDS,
  employeeFormSchema,
  getEmployeeFormDefaults,
  type EmployeeFormValues,
} from '../schemas/employeeFormSchema'
import type { Employee } from '../types/employee.types'

interface EmployeeFormProps {
  /** The employee being edited; absent when registering a new one. */
  employee?: Employee
  /** Saves the values; a rejected promise (ApiError) is shown on the form. */
  onSubmit: (values: EmployeeFormValues) => Promise<void>
  onCancel: () => void
  isPending: boolean
}

export function EmployeeForm({ employee, onSubmit, onCancel, isPending }: EmployeeFormProps) {
  const { can } = usePermissions()
  const isEdit = employee !== undefined
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: getEmployeeFormDefaults(employee),
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, EMPLOYEE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <FieldGroup>
        <div className="grid gap-6 sm:grid-cols-2">
          <FormTextField
            control={form.control}
            name="firstName"
            label="First name"
            autoComplete="off"
            maxLength={EMPLOYEE_FIELD_LIMITS.firstName}
            disabled={isPending}
          />
          <FormTextField
            control={form.control}
            name="lastName"
            label="Last name"
            autoComplete="off"
            maxLength={EMPLOYEE_FIELD_LIMITS.lastName}
            disabled={isPending}
          />
        </div>
        <FormTextField
          control={form.control}
          name="employeeNumber"
          label="Employee number"
          optional
          description={
            isEdit
              ? 'The official employee number. Clear it if it was entered by mistake.'
              : 'Leave blank if the person has no official number yet (e.g. National Service personnel). It can be added later.'
          }
          autoComplete="off"
          maxLength={EMPLOYEE_FIELD_LIMITS.employeeNumber}
          disabled={isPending}
        />
        <FormTextField
          control={form.control}
          name="email"
          label="Email address"
          type="email"
          description="Must be unique to this employee."
          autoComplete="off"
          maxLength={EMPLOYEE_FIELD_LIMITS.email}
          disabled={isPending}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <FormTextField
            control={form.control}
            name="phone"
            label="Phone"
            type="tel"
            optional
            autoComplete="off"
            maxLength={EMPLOYEE_FIELD_LIMITS.phone}
            disabled={isPending}
          />
          <FormTextField
            control={form.control}
            name="jobTitle"
            label="Job title"
            optional
            autoComplete="off"
            maxLength={EMPLOYEE_FIELD_LIMITS.jobTitle}
            disabled={isPending}
          />
        </div>

        {isEdit ? (
          <div className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
            <p>
              <span className="text-muted-foreground">Department: </span>
              <span className="font-medium">{employee.department?.name ?? 'None'}</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Department changes are recorded with “Transfer department”, which keeps the transfer history.
            </p>
          </div>
        ) : can(PERMISSIONS.departmentsView) ? (
          <FormControlField
            control={form.control}
            name="departmentId"
            label="Department"
            optional
            render={({ id, field, invalid, describedBy }) => (
              <DepartmentCombobox
                id={id}
                value={field.value}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                noneLabel="No department"
                placeholder="No department"
                disabled={isPending}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        ) : null}

        {can(PERMISSIONS.locationsView) ? (
          <FormControlField
            control={form.control}
            name="locationId"
            label="Location"
            optional
            description="Where the employee usually works."
            render={({ id, field, invalid, describedBy }) => (
              <LocationCombobox
                id={id}
                value={field.value}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                selectedOption={employee?.location ? { value: employee.location.id, label: employee.location.name } : null}
                noneLabel="No location"
                placeholder="No location"
                disabled={isPending}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        ) : employee?.location ? (
          <p className="text-sm text-muted-foreground">
            Location: {employee.location.name}. Changing it requires permission to view locations.
          </p>
        ) : null}
      </FieldGroup>
      <FormDialogFooter
        submitLabel={isEdit ? 'Save changes' : 'Register employee'}
        isPending={isPending}
        onCancel={onCancel}
        submitDisabled={isEdit && !form.formState.isDirty}
      />
    </form>
  )
}
