import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { FieldGroup } from '@/components/ui/field'
import { DepartmentCombobox } from '@/features/organisation-lookups'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { useTransferEmployee } from '../hooks/useEmployeeMutations'
import {
  TRANSFER_REASON_MAX_LENGTH,
  createEmployeeTransferSchema,
  toTransferEmployeeRequest,
  type EmployeeTransferFormValues,
} from '../schemas/employeeTransferSchema'
import type { Employee } from '../types/employee.types'

interface EmployeeTransferDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee: Employee
}

/** Moves an employee to another department through POST /api/employees/:id/transfer. */
export function EmployeeTransferDialog({ open, onOpenChange, employee }: EmployeeTransferDialogProps) {
  const mutation = useTransferEmployee(employee.id)

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title="Transfer department"
      description={`Move ${formatPersonName(employee)} to another department. The move is added to the department history; the employment status does not change.`}
    >
      <EmployeeTransferForm
        employee={employee}
        isPending={mutation.isPending}
        onCancel={() => onOpenChange(false)}
        onSubmit={async (values) => {
          await mutation.mutateAsync(toTransferEmployeeRequest(values))
          toast.success('Transfer recorded', { description: formatPersonName(employee) })
          onOpenChange(false)
        }}
      />
    </FormDialog>
  )
}

interface EmployeeTransferFormProps {
  employee: Employee
  isPending: boolean
  onCancel: () => void
  onSubmit: (values: EmployeeTransferFormValues) => Promise<void>
}

function EmployeeTransferForm({ employee, isPending, onCancel, onSubmit }: EmployeeTransferFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => createEmployeeTransferSchema(employee.departmentId), [employee.departmentId])
  const form = useForm<EmployeeTransferFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { toDepartmentId: '', effectiveDate: getTodayAsIsoDate(), reason: '' },
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      const applied = applyServerFieldErrors(error, form.setError, ['toDepartmentId', 'effectiveDate', 'reason'])
      if (!applied) setFormError(getErrorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <p className="text-sm">
        <span className="text-muted-foreground">Current department: </span>
        <span className="font-medium">{employee.department?.name ?? 'None'}</span>
      </p>
      <FieldGroup>
        <FormControlField
          control={form.control}
          name="toDepartmentId"
          label="New department"
          render={({ id, field, invalid, describedBy }) => (
            <DepartmentCombobox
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
        <FormTextField
          control={form.control}
          name="effectiveDate"
          label="Effective date"
          type="date"
          disabled={isPending}
          className="w-full sm:w-48"
        />
        <FormTextareaField
          control={form.control}
          name="reason"
          label="Reason"
          optional
          rows={3}
          maxLength={TRANSFER_REASON_MAX_LENGTH}
          disabled={isPending}
        />
      </FieldGroup>
      <FormDialogFooter submitLabel="Record transfer" isPending={isPending} onCancel={onCancel} />
    </form>
  )
}
