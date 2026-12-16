import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FieldGroup } from '@/components/ui/field'
import { usePermissions } from '@/features/auth'
import { EmployeeCombobox } from '@/features/organisation-lookups'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatPersonName, formatPersonNameLastFirst } from '@/lib/formatting/personNameFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  DEPARTMENT_CODE_MAX_LENGTH,
  DEPARTMENT_FORM_FIELDS,
  DEPARTMENT_NAME_MAX_LENGTH,
  departmentFormSchema,
  getDepartmentFormDefaults,
  type DepartmentFormValues,
} from '../schemas/departmentFormSchema'
import type { Department } from '../types/department.types'

interface DepartmentFormProps {
  /** The department being edited; absent when creating. */
  department?: Department
  /** Saves the values; a rejected promise (ApiError) is shown on the form. */
  onSubmit: (values: DepartmentFormValues) => Promise<void>
  onCancel: () => void
  isPending: boolean
}

export function DepartmentForm({ department, onSubmit, onCancel, isPending }: DepartmentFormProps) {
  const { can } = usePermissions()
  const canPickManager = can(PERMISSIONS.employeesView)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<DepartmentFormValues>({
    resolver: zodResolver(departmentFormSchema),
    defaultValues: getDepartmentFormDefaults(department),
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, DEPARTMENT_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  const currentManager = department?.manager
    ? { value: department.manager.id, label: formatPersonNameLastFirst(department.manager) }
    : null

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <FieldGroup>
        <FormTextField
          control={form.control}
          name="name"
          label="Name"
          autoComplete="off"
          maxLength={DEPARTMENT_NAME_MAX_LENGTH}
          disabled={isPending}
        />
        <FormTextField
          control={form.control}
          name="code"
          label="Code"
          description="A short unique code, e.g. FIN or IT-OPS. Letters, digits, - and _ only; saved in upper case."
          autoComplete="off"
          maxLength={DEPARTMENT_CODE_MAX_LENGTH}
          className="uppercase"
          disabled={isPending}
        />
        {canPickManager ? (
          <FormControlField
            control={form.control}
            name="managerEmployeeId"
            label="Manager"
            optional
            description="The employee who manages this department."
            render={({ id, field, invalid, describedBy }) => (
              <EmployeeCombobox
                id={id}
                value={field.value}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                selectedOption={currentManager}
                noneLabel="No manager"
                placeholder="No manager"
                disabled={isPending}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        ) : department?.manager ? (
          <p className="text-sm text-muted-foreground">
            Manager: {formatPersonName(department.manager)}. Changing the manager requires permission to view employees.
          </p>
        ) : null}
      </FieldGroup>
      <FormDialogFooter
        submitLabel={department ? 'Save changes' : 'Create department'}
        isPending={isPending}
        onCancel={onCancel}
        submitDisabled={Boolean(department) && !form.formState.isDirty}
      />
    </form>
  )
}
