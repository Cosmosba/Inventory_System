import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { DetailList } from '@/components/data-display/DetailList'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { ASSET_CONDITIONS, AssetConditionBadge, AssetTagValue, getAssetConditionLabel } from '@/features/assets'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatDate } from '@/lib/formatting/dateFormatting'
import { formatRecipientName } from '../formatting/assignmentPresentation'
import { useReturnAsset } from '../hooks/useAssignmentMutations'
import {
  RETURN_ASSET_FORM_FIELDS,
  RETURN_NOTES_MAX_LENGTH,
  getReturnAssetFormDefaults,
  returnAssetFormSchema,
  toReturnAssetRequest,
  type ReturnAssetFormValues,
} from '../schemas/returnAssetFormSchema'
import type { Assignment } from '../types/assignment.types'

const CONDITION_OPTIONS = ASSET_CONDITIONS.map((condition) => ({
  value: condition,
  label: getAssetConditionLabel(condition),
}))

interface ReturnAssetDialogProps {
  /** The open assignment to close. */
  assignment: Assignment
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Records the return of an assigned asset (POST /api/assignments/:id/return)
 * in two steps: the condition and notes, then a review that must be
 * confirmed. The return time is set by the backend.
 */
export function ReturnAssetDialog({ assignment, open, onOpenChange }: ReturnAssetDialogProps) {
  const mutation = useReturnAsset(assignment.id)
  const [step, setStep] = useState<'details' | 'review'>('details')
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ReturnAssetFormValues>({
    resolver: zodResolver(returnAssetFormSchema),
    defaultValues: getReturnAssetFormDefaults(assignment.asset.condition),
  })
  const recipient = formatRecipientName(assignment.employee)

  const review = form.handleSubmit(() => {
    setFormError(null)
    setStep('review')
  })

  async function confirm() {
    setFormError(null)
    try {
      const returned = await mutation.mutateAsync(toReturnAssetRequest(form.getValues()))
      toast.success('Asset returned', { description: `${returned.asset.assetTag} from ${recipient}` })
      onOpenChange(false)
    } catch (error) {
      setStep('details')
      if (!applyServerFieldErrors(error, form.setError, RETURN_ASSET_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  }

  // Read when the review step renders; the form is not shown then, so the values cannot change.
  const values = form.getValues()

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title={step === 'details' ? 'Return asset' : 'Confirm the return'}
      description={
        <>
          <AssetTagValue assetTag={assignment.asset.assetTag} className="font-medium text-foreground" /> ·{' '}
          {assignment.asset.name}, assigned to {recipient} since {formatDate(assignment.assignedAt)}.
        </>
      }
    >
      {step === 'details' ? (
        <form onSubmit={review} noValidate className="space-y-6">
          <FormErrorAlert message={formError} />
          <FieldGroup>
            <FormSelectField
              control={form.control}
              name="returnCondition"
              label="Condition on return"
              options={CONDITION_OPTIONS}
              description={`Recorded as ${getAssetConditionLabel(assignment.asset.condition)} before the return. The asset takes the condition you choose.`}
            />
            <FormTextareaField
              control={form.control}
              name="returnNotes"
              label="Return notes"
              optional
              rows={3}
              maxLength={RETURN_NOTES_MAX_LENGTH}
              placeholder="e.g. Charger missing, screen scratched"
            />
          </FieldGroup>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Review return</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <DetailList
            columns={2}
            items={[
              { label: 'Returned from', value: recipient },
              { label: 'Return date', value: 'Now, when you confirm' },
              { label: 'Condition on return', value: <AssetConditionBadge condition={values.returnCondition} /> },
              { label: 'Return notes', value: values.returnNotes.trim() || null, emptyText: 'None' },
            ]}
          />
          <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
            The assignment will be closed. The asset becomes Available, its condition is set to{' '}
            {getAssetConditionLabel(values.returnCondition)}, and its department and location are cleared. A
            return cannot be undone here.
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setStep('details')} disabled={mutation.isPending}>
              <ArrowLeft aria-hidden />
              Back
            </Button>
            <Button type="button" onClick={() => void confirm()} disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              Confirm return
            </Button>
          </div>
        </div>
      )}
    </FormDialog>
  )
}
