import { useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { FieldGroup } from '@/components/ui/field'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { getEmployeeStatusLabel } from '../formatting/employeeStatusPresentation'
import { useChangeEmployeeStatus } from '../hooks/useEmployeeMutations'
import {
  STATUS_CHANGE_REASON_MAX_LENGTH,
  createEmployeeStatusChangeSchema,
  toChangeEmployeeStatusRequest,
  type EmployeeStatusChangeFormValues,
} from '../schemas/employeeStatusChangeSchema'
import { EMPLOYEE_STATUSES, type Employee } from '../types/employee.types'
import { EmployeeStatusBadge } from './EmployeeStatusBadge'

interface EmployeeStatusDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee: Employee
}

/** Changes an employee's status through PATCH /api/employees/:id/status. */
export function EmployeeStatusDialog({ open, onOpenChange, employee }: EmployeeStatusDialogProps) {
  const mutation = useChangeEmployeeStatus(employee.id)

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title="Change employment status"
      description={`Set a new status for ${formatPersonName(employee)}. The change is recorded in the audit log.`}
    >
      <EmployeeStatusForm
        employee={employee}
        isPending={mutation.isPending}
        onCancel={() => onOpenChange(false)}
        onSubmit={async (values) => {
          const saved = await mutation.mutateAsync(toChangeEmployeeStatusRequest(values))
          toast.success('Status changed', {
            description: `${formatPersonName(saved)} is now ${getEmployeeStatusLabel(saved.status).toLowerCase()}.`,
          })
          onOpenChange(false)
        }}
      />
    </FormDialog>
  )
}

interface EmployeeStatusFormProps {
  employee: Employee
  isPending: boolean
  onCancel: () => void
  onSubmit: (values: EmployeeStatusChangeFormValues) => Promise<void>
}

function EmployeeStatusForm({ employee, isPending, onCancel, onSubmit }: EmployeeStatusFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const schema = useMemo(() => createEmployeeStatusChangeSchema(employee.status), [employee.status])
  const form = useForm<EmployeeStatusChangeFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { status: '', reason: '' },
  })
  const statusOptions = EMPLOYEE_STATUSES.filter((status) => status !== employee.status).map((status) => ({
    value: status,
    label: getEmployeeStatusLabel(status),
  }))

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, ['status', 'reason'])) setFormError(getErrorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Current status:</span>
        <EmployeeStatusBadge status={employee.status} />
      </div>
      <FieldGroup>
        <FormSelectField
          control={form.control}
          name="status"
          label="New status"
          options={statusOptions}
          placeholder="Choose a status"
          disabled={isPending}
          description="Only the status changes. The department, location and any linked user account stay as they are; to move the employee to another department, use “Transfer department”."
        />
        <FormTextareaField
          control={form.control}
          name="reason"
          label="Reason"
          optional
          rows={3}
          maxLength={STATUS_CHANGE_REASON_MAX_LENGTH}
          disabled={isPending}
        />
      </FieldGroup>
      <FormDialogFooter submitLabel="Change status" isPending={isPending} onCancel={onCancel} />
    </form>
  )
}
