import { useRef, useState, type FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, type UseFormSetError } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { FieldGroup } from '@/components/ui/field'
import { AssetCombobox, AssetConditionBadge, AssetTagValue, type AssetCondition } from '@/features/assets'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import {
  REPORT_MAINTENANCE_FORM_FIELDS,
  createReportMaintenanceFormSchema,
  getReportMaintenanceFormDefaults,
  type ReportMaintenanceFormValues,
} from '../schemas/reportMaintenanceFormSchema'
import { MAINTENANCE_FIELD_LIMITS } from '../schemas/maintenanceFieldRules'
import { MaintenanceUserCombobox } from './MaintenanceUserCombobox'

/** The asset being reported when it is already known (e.g. from its details page). */
export interface MaintenanceAsset {
  id: string
  assetTag: string
  name: string
  condition: AssetCondition
}

/**
 * The backend reports an asset that is not Available (assigned, already under
 * maintenance, retired, disposed) with 409 and an assigned user who no longer
 * exists with 404, without field details. They are shown on the matching field.
 */
function applyEligibilityError(
  error: unknown,
  setError: UseFormSetError<ReportMaintenanceFormValues>,
  assetIsFixed: boolean,
): boolean {
  if (!isApiError(error)) return false
  if (error.status === 409 && !assetIsFixed) {
    setError('assetId', { type: 'server', message: `${error.message} Choose another asset.` })
    return true
  }
  if (error.status === 404 && /user/i.test(error.message)) {
    setError('assignedToUserId', { type: 'server', message: error.message })
    return true
  }
  return false
}

interface ReportMaintenanceFormProps {
  asset?: MaintenanceAsset
  canAssignUser: boolean
  onSubmit: (values: ReportMaintenanceFormValues) => Promise<void>
  onCancel: () => void
  isPending: boolean
}

export function ReportMaintenanceForm({ asset, canAssignUser, onSubmit, onCancel, isPending }: ReportMaintenanceFormProps) {
  const [today] = useState(getTodayAsIsoDate)
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ReportMaintenanceFormValues>({
    resolver: zodResolver(createReportMaintenanceFormSchema(today)),
    defaultValues: getReportMaintenanceFormDefaults(asset?.id, today),
  })

  // Guards against a second submission before the pending state reaches the button.
  const submitting = useRef(false)

  async function save(values: ReportMaintenanceFormValues) {
    if (submitting.current) return
    submitting.current = true
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (applyEligibilityError(error, form.setError, asset !== undefined)) return
      if (!applyServerFieldErrors(error, form.setError, REPORT_MAINTENANCE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => void form.handleSubmit(save)(event)

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      <FieldGroup>
        {asset ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
            <span className="text-muted-foreground">Asset:</span>
            <AssetTagValue assetTag={asset.assetTag} className="font-medium" />
            <span>· {asset.name}</span>
            <AssetConditionBadge condition={asset.condition} />
          </div>
        ) : (
          <FormControlField
            control={form.control}
            name="assetId"
            label="Asset"
            description="Only available assets can be sent for maintenance. Return an assigned asset first."
            render={({ id, field, invalid, describedBy }) => (
              <AssetCombobox
                status="AVAILABLE"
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
        <FormTextareaField
          control={form.control}
          name="problemDescription"
          label="Problem"
          rows={4}
          maxLength={MAINTENANCE_FIELD_LIMITS.problemDescription}
          placeholder="e.g. Screen flickers after a few minutes; battery does not charge"
          disabled={isPending}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <FormTextField
            control={form.control}
            name="reportedDate"
            label="Reported on"
            type="date"
            max={today}
            disabled={isPending}
          />
          <FormTextField
            control={form.control}
            name="technician"
            label="Technician"
            optional
            maxLength={MAINTENANCE_FIELD_LIMITS.technician}
            description="A person or service company; free text."
            autoComplete="off"
            disabled={isPending}
          />
        </div>
        {canAssignUser ? (
          <FormControlField
            control={form.control}
            name="assignedToUserId"
            label="Assigned to"
            optional
            description="The user account responsible for following the record up."
            render={({ id, field, invalid, describedBy }) => (
              <MaintenanceUserCombobox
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
        ) : null}
        <FormTextareaField
          control={form.control}
          name="notes"
          label="Notes"
          optional
          rows={3}
          maxLength={MAINTENANCE_FIELD_LIMITS.notes}
          disabled={isPending}
        />
      </FieldGroup>
      <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
        The asset’s status becomes Under maintenance until the record is resolved or cancelled. It cannot be
        assigned meanwhile.
      </p>
      <FormDialogFooter submitLabel="Report maintenance" isPending={isPending} onCancel={onCancel} />
    </form>
  )
}
