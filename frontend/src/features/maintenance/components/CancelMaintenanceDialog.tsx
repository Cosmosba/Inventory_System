import { useRef, useState, type FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { getAssetStatusLabel } from '@/features/assets'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { useCancelMaintenance } from '../hooks/useMaintenanceMutations'
import {
  CANCEL_MAINTENANCE_FORM_FIELDS,
  cancelMaintenanceFormSchema,
  getCancelMaintenanceFormDefaults,
  toCancelMaintenanceRequest,
  type CancelMaintenanceFormValues,
} from '../schemas/closeMaintenanceFormSchemas'
import { MAINTENANCE_FIELD_LIMITS } from '../schemas/maintenanceFieldRules'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { MaintenanceRecordSummary } from './MaintenanceRecordSummary'

interface CancelMaintenanceDialogProps {
  record: MaintenanceRecord
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Cancels an open record (PATCH /api/maintenance/:id/cancel): closed without
 * a resolution. The asset becomes Available again; its condition is unchanged.
 */
export function CancelMaintenanceDialog({ record, open, onOpenChange }: CancelMaintenanceDialogProps) {
  const mutation = useCancelMaintenance(record.id)
  const [formError, setFormError] = useState<string | null>(null)
  const submitting = useRef(false)
  const form = useForm<CancelMaintenanceFormValues>({
    resolver: zodResolver(cancelMaintenanceFormSchema),
    defaultValues: getCancelMaintenanceFormDefaults(record),
  })

  async function cancelRecord(values: CancelMaintenanceFormValues) {
    if (submitting.current) return
    submitting.current = true
    setFormError(null)
    try {
      const cancelled = await mutation.mutateAsync(toCancelMaintenanceRequest(record, values))
      toast.success('Maintenance cancelled', {
        description: `${cancelled.asset.assetTag} is now ${getAssetStatusLabel(cancelled.asset.status)}.`,
      })
      onOpenChange(false)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, CANCEL_MAINTENANCE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => void form.handleSubmit(cancelRecord)(event)
  const pending = mutation.isPending

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={pending}
      title="Cancel maintenance record"
      description={<MaintenanceRecordSummary record={record} />}
    >
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <FormTextareaField
            control={form.control}
            name="notes"
            label="Notes"
            optional
            rows={3}
            maxLength={MAINTENANCE_FIELD_LIMITS.notes}
            description="Why the record is cancelled. These replace the record’s notes."
            disabled={pending}
          />
        </FieldGroup>
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-foreground">
          The record will be closed without a resolution and can no longer be changed or reopened. The asset becomes
          Available again; its condition is not changed.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            Keep record
          </Button>
          <Button type="submit" variant="destructive" disabled={pending}>
            {pending ? <Spinner /> : null}
            Cancel record
          </Button>
        </div>
      </form>
    </FormDialog>
  )
}
