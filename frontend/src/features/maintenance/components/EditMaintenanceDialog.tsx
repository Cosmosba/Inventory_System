import { useRef, useState, type FormEvent } from 'react'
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
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { useUpdateMaintenance } from '../hooks/useMaintenanceMutations'
import { useMaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { MAINTENANCE_FIELD_LIMITS } from '../schemas/maintenanceFieldRules'
import {
  UPDATE_MAINTENANCE_FORM_FIELDS,
  getUpdateMaintenanceFormDefaults,
  toUpdateMaintenanceRequest,
  updateMaintenanceFormSchema,
  type UpdateMaintenanceFormValues,
} from '../schemas/updateMaintenanceFormSchema'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { MaintenanceRecordSummary } from './MaintenanceRecordSummary'
import { MaintenanceUserCombobox } from './MaintenanceUserCombobox'

interface EditMaintenanceDialogProps {
  record: MaintenanceRecord
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Edits an open record (PATCH /api/maintenance/:id) with only the changed
 * fields. The problem description and reported date cannot be changed.
 */
export function EditMaintenanceDialog({ record, open, onOpenChange }: EditMaintenanceDialogProps) {
  const mutation = useUpdateMaintenance(record.id)
  const permissions = useMaintenancePermissions()
  const [formError, setFormError] = useState<string | null>(null)
  const submitting = useRef(false)
  const form = useForm<UpdateMaintenanceFormValues>({
    resolver: zodResolver(updateMaintenanceFormSchema),
    defaultValues: getUpdateMaintenanceFormDefaults(record),
  })

  async function save(values: UpdateMaintenanceFormValues) {
    if (submitting.current) return
    const body = toUpdateMaintenanceRequest(record, values, permissions.assignUser)
    if (Object.keys(body).length === 0) {
      onOpenChange(false)
      return
    }
    submitting.current = true
    setFormError(null)
    try {
      await mutation.mutateAsync(body)
      toast.success('Maintenance record updated', { description: record.asset.assetTag })
      onOpenChange(false)
    } catch (error) {
      if (isApiError(error) && error.status === 404 && /user/i.test(error.message)) {
        form.setError('assignedToUserId', { type: 'server', message: error.message })
      } else if (!applyServerFieldErrors(error, form.setError, UPDATE_MAINTENANCE_FORM_FIELDS)) {
        setFormError(getErrorMessage(error))
      }
    } finally {
      submitting.current = false
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => void form.handleSubmit(save)(event)
  const pending = mutation.isPending

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={pending}
      title="Edit maintenance record"
      description={<MaintenanceRecordSummary record={record} />}
    >
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <FormTextareaField
            control={form.control}
            name="repairDescription"
            label="Work performed"
            optional
            rows={4}
            maxLength={MAINTENANCE_FIELD_LIMITS.repairDescription}
            placeholder="Diagnosis and the work done so far"
            disabled={pending}
          />
          <div className="grid gap-6 sm:grid-cols-2">
            <FormTextField
              control={form.control}
              name="technician"
              label="Technician"
              optional
              maxLength={MAINTENANCE_FIELD_LIMITS.technician}
              autoComplete="off"
              disabled={pending}
            />
            <FormTextField
              control={form.control}
              name="repairCost"
              label="Repair cost"
              optional
              inputMode="decimal"
              autoComplete="off"
              description="No currency is recorded."
              disabled={pending}
            />
          </div>
          {permissions.assignUser ? (
            <FormControlField
              control={form.control}
              name="assignedToUserId"
              label="Assigned to"
              optional
              render={({ id, field, invalid, describedBy }) => (
                <MaintenanceUserCombobox
                  id={id}
                  value={field.value}
                  selectedOption={
                    record.assignedTo && field.value === record.assignedTo.id
                      ? { value: record.assignedTo.id, label: record.assignedTo.username }
                      : undefined
                  }
                  onSelect={(option) => field.onChange(option?.value ?? '')}
                  onBlur={field.onBlur}
                  triggerRef={field.ref}
                  disabled={pending}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                />
              )}
            />
          ) : null}
          <FormTextareaField
            control={form.control}
            name="notes"
            label="Notes"
            optional
            rows={3}
            maxLength={MAINTENANCE_FIELD_LIMITS.notes}
            disabled={pending}
          />
        </FieldGroup>
        <FormDialogFooter submitLabel="Save changes" isPending={pending} onCancel={() => onOpenChange(false)} />
      </form>
    </FormDialog>
  )
}
