import { useRef, useState, type FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { DetailList } from '@/components/data-display/DetailList'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { ActiveEmployeeCombobox, DepartmentCombobox, EmployeeCombobox } from '@/features/organisation-lookups'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { STOCK_MOVEMENT_KIND_LABELS, formatQuantity, formatQuantityChange } from '../formatting/stockPresentation'
import { useRecordStockMovement } from '../hooks/useStockMutations'
import { useStockPermissions } from '../hooks/useStockPermissions'
import { getQuantityChange } from '../rules/stockRules'
import {
  MOVEMENT_FIELD_LIMITS,
  STOCK_MOVEMENT_FORM_FIELDS,
  createStockMovementFormSchema,
  getStockMovementFormDefaults,
  toStockMovementRequest,
  type StockMovementFormValues,
} from '../schemas/stockMovementFormSchema'
import type { StockItem, StockMovementKind } from '../types/stock.types'

const DIRECTION_OPTIONS = [
  { value: 'increase', label: 'Increase (add units)' },
  { value: 'decrease', label: 'Decrease (remove units)' },
]

const DESCRIPTIONS: Record<StockMovementKind, string> = {
  issue: 'Hand out units from stock. The quantity is deducted from the balance.',
  return: 'Bring units back into stock, e.g. unused items returned by an employee.',
  adjust: 'Correct the balance, e.g. after a stock count, or set an opening balance. The adjustment is recorded in the movement history.',
  dispose: 'Write off damaged, expired or lost units. The quantity is deducted from the balance.',
}

/** Adjustments and disposals are reviewed and confirmed before they are recorded. */
const NEEDS_REVIEW: Record<StockMovementKind, boolean> = { issue: false, return: false, adjust: true, dispose: true }

interface StockMovementDialogProps {
  item: StockItem
  kind: StockMovementKind
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Prefills the reference, e.g. "Opening balance". */
  defaultReference?: string
}

/**
 * Records one stock movement through its dedicated endpoint (issue, return,
 * adjust or dispose). The backend computes and stores the new balance; this
 * dialog only previews it. The submit button is disabled while the request
 * runs, and a second submission is ignored, so a movement is never recorded
 * twice by a double click.
 */
export function StockMovementDialog({ item, kind, open, onOpenChange, defaultReference }: StockMovementDialogProps) {
  const permissions = useStockPermissions()
  const mutation = useRecordStockMovement(item.id)
  const submitting = useRef(false)
  const [step, setStep] = useState<'details' | 'review'>('details')
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<StockMovementFormValues>({
    resolver: zodResolver(createStockMovementFormSchema(kind, item.currentQuantity, item.unit)),
    defaultValues: getStockMovementFormDefaults({ reference: defaultReference }),
  })
  const labels = STOCK_MOVEMENT_KIND_LABELS[kind]
  const [quantityText, direction] = useWatch({ control: form.control, name: ['quantity', 'direction'] })
  const quantity = /^\d+$/.test(quantityText.trim()) ? Number(quantityText.trim()) : null
  const change = quantity === null ? null : getQuantityChange(kind, quantity, direction)
  const balanceAfter = change === null ? null : item.currentQuantity + change
  const hasRecipient = kind === 'issue' || kind === 'return'

  async function record(values: StockMovementFormValues) {
    if (submitting.current) return
    submitting.current = true
    setFormError(null)
    try {
      const movement = await mutation.mutateAsync(toStockMovementRequest(kind, values))
      toast.success(labels.done, {
        description: `${item.name}: ${formatQuantityChange(movement.quantity)} ${item.unit}, ${formatQuantity(movement.quantityAfter, item.unit)} now in stock`,
      })
      onOpenChange(false)
    } catch (error) {
      setStep('details')
      if (!applyServerFieldErrors(error, form.setError, STOCK_MOVEMENT_FORM_FIELDS)) setFormError(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  async function onValid(values: StockMovementFormValues) {
    if (NEEDS_REVIEW[kind]) {
      setFormError(null)
      setStep('review')
      return
    }
    await record(values)
  }

  // handleSubmit is called inside the event, so the double-submit guard is only read in event handlers.
  const submit = (event: FormEvent<HTMLFormElement>) => void form.handleSubmit(onValid)(event)

  const values = form.getValues()

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title={step === 'details' ? labels.title : `Confirm: ${labels.title.toLowerCase()}`}
      description={
        <>
          <span className="font-medium text-foreground">{item.name}</span> ({item.sku}) ·{' '}
          {formatQuantity(item.currentQuantity, item.unit)} in stock now.
        </>
      }
    >
      {step === 'details' ? (
        <form onSubmit={submit} noValidate className="space-y-6">
          <FormErrorAlert message={formError} />
          <p className="text-sm text-muted-foreground">{DESCRIPTIONS[kind]}</p>
          <FieldGroup>
            {kind === 'adjust' ? (
              <FormSelectField
                control={form.control}
                name="direction"
                label="Adjustment"
                options={DIRECTION_OPTIONS}
                disabled={mutation.isPending}
              />
            ) : null}
            <FormTextField
              control={form.control}
              name="quantity"
              label={`Quantity (${item.unit})`}
              inputMode="numeric"
              autoComplete="off"
              disabled={mutation.isPending}
            />
            {balanceAfter !== null && change !== null ? (
              <p className="-mt-3 text-sm text-muted-foreground" aria-live="polite">
                Balance after: {formatQuantity(item.currentQuantity, item.unit)} {formatQuantityChange(change)} ={' '}
                <span className={balanceAfter < 0 ? 'font-medium text-destructive' : 'font-medium text-foreground'}>
                  {formatQuantity(balanceAfter, item.unit)}
                </span>
              </p>
            ) : null}
            {hasRecipient && permissions.viewEmployees ? (
              <FormControlField
                control={form.control}
                name="employeeId"
                label={kind === 'issue' ? 'Issued to employee' : 'Returned by employee'}
                optional
                render={({ id, field, invalid, describedBy }) => {
                  const Picker = kind === 'issue' ? ActiveEmployeeCombobox : EmployeeCombobox
                  return (
                    <Picker
                      id={id}
                      value={field.value}
                      onSelect={(option) => field.onChange(option?.value ?? '')}
                      onBlur={field.onBlur}
                      triggerRef={field.ref}
                      noneLabel="No employee"
                      placeholder="No employee"
                      disabled={mutation.isPending}
                      aria-invalid={invalid || undefined}
                      aria-describedby={describedBy}
                    />
                  )
                }}
              />
            ) : null}
            {hasRecipient && permissions.viewDepartments ? (
              <FormControlField
                control={form.control}
                name="departmentId"
                label={kind === 'issue' ? 'Issued to department' : 'Returned by department'}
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
                    disabled={mutation.isPending}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                  />
                )}
              />
            ) : null}
            <FormTextField
              control={form.control}
              name="reference"
              label="Reference"
              optional
              description={kind === 'adjust' ? 'e.g. Stock count 2026-12, or Opening balance.' : 'e.g. a request or ticket number.'}
              autoComplete="off"
              maxLength={MOVEMENT_FIELD_LIMITS.reference}
              disabled={mutation.isPending}
            />
            <FormTextareaField
              control={form.control}
              name="notes"
              label={kind === 'adjust' || kind === 'dispose' ? 'Reason' : 'Notes'}
              optional
              rows={3}
              maxLength={MOVEMENT_FIELD_LIMITS.notes}
              disabled={mutation.isPending}
            />
          </FieldGroup>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Spinner /> : null}
              {NEEDS_REVIEW[kind] ? 'Review' : labels.action}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-6">
          <FormErrorAlert message={formError} />
          <DetailList
            columns={2}
            items={[
              { label: 'Change', value: change === null ? null : `${formatQuantityChange(change)} ${item.unit}` },
              { label: 'Balance after', value: balanceAfter === null ? null : formatQuantity(balanceAfter, item.unit) },
              { label: 'Reference', value: values.reference.trim() || null, emptyText: 'None' },
              { label: 'Reason', value: values.notes.trim() || null, emptyText: 'None' },
            ]}
          />
          <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
            {kind === 'dispose'
              ? 'The units are written off and removed from the balance. A disposal cannot be undone here; a later adjustment would be a separate movement.'
              : 'The adjustment is recorded in the movement history with your user name. It cannot be edited or deleted; a correction is a further adjustment.'}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setStep('details')} disabled={mutation.isPending}>
              <ArrowLeft aria-hidden />
              Back
            </Button>
            <Button
              type="button"
              variant={kind === 'dispose' ? 'destructive' : 'default'}
              onClick={() => void record(form.getValues())}
              disabled={mutation.isPending}
            >
              {mutation.isPending ? <Spinner /> : null}
              {kind === 'dispose' ? 'Confirm disposal' : 'Confirm adjustment'}
            </Button>
          </div>
        </div>
      )}
    </FormDialog>
  )
}
