import { useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { DetailList } from '@/components/data-display/DetailList'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { ASSET_CONDITIONS, AssetConditionBadge, getAssetConditionLabel, getAssetStatusLabel } from '@/features/assets'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatRepairCost } from '../formatting/maintenancePresentation'
import { useResolveMaintenance } from '../hooks/useMaintenanceMutations'
import {
  RESOLVE_MAINTENANCE_FORM_FIELDS,
  getResolveMaintenanceFormDefaults,
  resolveMaintenanceFormSchema,
  toResolveMaintenanceRequest,
  type ResolveMaintenanceFormValues,
} from '../schemas/closeMaintenanceFormSchemas'
import { MAINTENANCE_FIELD_LIMITS } from '../schemas/maintenanceFieldRules'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { MaintenanceRecordSummary } from './MaintenanceRecordSummary'

const CONDITION_OPTIONS = ASSET_CONDITIONS.map((condition) => ({
  value: condition,
  label: getAssetConditionLabel(condition),
}))

interface ResolveMaintenanceDialogProps {
  record: MaintenanceRecord
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Resolves an open record (PATCH /api/maintenance/:id/resolve) in two steps:
 * the outcome, then a review that must be confirmed. The resolved date is set
 * by the backend; the asset becomes Available with the chosen condition.
 */
export function ResolveMaintenanceDialog({ record, open, onOpenChange }: ResolveMaintenanceDialogProps) {
  const mutation = useResolveMaintenance(record.id)
  const [step, setStep] = useState<'details' | 'review'>('details')
  const [formError, setFormError] = useState<string | null>(null)
  const submitting = useRef(false)
  const form = useForm<ResolveMaintenanceFormValues>({
    resolver: zodResolver(resolveMaintenanceFormSchema),
    defaultValues: getResolveMaintenanceFormDefaults(record),
  })

  const review = form.handleSubmit(() => {
    setFormError(null)
    setStep('review')
  })

  async function confirm() {
    if (submitting.current) return
    submitting.current = true
    setFormError(null)
    try {
      const resolved = await mutation.mutateAsync(toResolveMaintenanceRequest(record, form.getValues()))
      toast.success('Maintenance resolved', {
        description: `${resolved.asset.assetTag} is now ${getAssetStatusLabel(resolved.asset.status)}, condition ${getAssetConditionLabel(resolved.asset.condition)}.`,
      })
      onOpenChange(false)
    } catch (error) {
      setStep('details')
      if (!applyServerFieldErrors(error, form.setError, RESOLVE_MAINTENANCE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  // Read when the review step renders; the form is not shown then, so the values cannot change.
  const values = form.getValues()
  const pending = mutation.isPending

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={pending}
      title={step === 'details' ? 'Resolve maintenance' : 'Confirm the resolution'}
      description={<MaintenanceRecordSummary record={record} />}
    >
      {step === 'details' ? (
        <form onSubmit={review} noValidate className="space-y-6">
          <FormErrorAlert message={formError} />
          <FieldGroup>
            <FormSelectField
              control={form.control}
              name="resolvedCondition"
              label="Asset condition after the work"
              options={CONDITION_OPTIONS}
              description={`Currently ${getAssetConditionLabel(record.asset.condition)}. The asset takes the condition you choose.`}
            />
            <FormTextareaField
              control={form.control}
              name="repairDescription"
              label="Work performed"
              optional
              rows={4}
              maxLength={MAINTENANCE_FIELD_LIMITS.repairDescription}
              placeholder="What was found and what was done"
            />
            <FormTextField
              control={form.control}
              name="repairCost"
              label="Repair cost"
              optional
              inputMode="decimal"
              autoComplete="off"
              description="No currency is recorded."
            />
            <FormTextareaField
              control={form.control}
              name="notes"
              label="Notes"
              optional
              rows={3}
              maxLength={MAINTENANCE_FIELD_LIMITS.notes}
              description="These replace the record’s notes."
            />
          </FieldGroup>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Review resolution</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <FormErrorAlert message={formError} />
          <DetailList
            columns={2}
            items={[
              { label: 'Resolved date', value: 'Today, when you confirm' },
              { label: 'Asset condition', value: <AssetConditionBadge condition={values.resolvedCondition} /> },
              { label: 'Repair cost', value: formatRepairCost(values.repairCost.trim() || null), emptyText: 'Not recorded' },
              {
                label: 'Work performed',
                value: values.repairDescription.trim() ? (
                  <span className="whitespace-pre-line">{values.repairDescription.trim()}</span>
                ) : null,
                emptyText: 'Not recorded',
                fullWidth: true,
              },
            ]}
          />
          <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
            The record will be closed and can no longer be changed. The asset becomes Available with the condition{' '}
            {getAssetConditionLabel(values.resolvedCondition)}.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setStep('details')} disabled={pending}>
              <ArrowLeft aria-hidden />
              Back
            </Button>
            <Button type="button" onClick={() => void confirm()} disabled={pending}>
              {pending ? <Spinner /> : null}
              Confirm resolution
            </Button>
          </div>
        </div>
      )}
    </FormDialog>
  )
}
