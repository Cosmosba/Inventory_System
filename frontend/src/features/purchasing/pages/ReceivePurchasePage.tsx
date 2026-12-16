import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ListChecks } from 'lucide-react'
import { useForm, useWatch, type Control, type UseFormSetValue } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { DetailList } from '@/components/data-display/DetailList'
import { ErrorState } from '@/components/feedback/ErrorState'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { PurchaseStatusBadge } from '../components/PurchaseStatusBadge'
import { useReceivePurchase } from '../hooks/usePurchaseMutations'
import { usePurchasePermissions } from '../hooks/usePurchasePermissions'
import { usePurchaseDetails } from '../hooks/usePurchaseQueries'
import { getAvailablePurchaseActions, getOutstandingQuantity } from '../rules/purchaseRules'
import {
  RECEIVE_FIELD_LIMITS,
  RECEIVE_FORM_FIELDS,
  getReceiveFormDefaults,
  getReceiveQuantity,
  getReceiveSummary,
  parseSerialNumbers,
  receivePurchaseFormSchema,
  toReceivePurchaseRequest,
  type ReceivePurchaseFormValues,
} from '../schemas/receivePurchaseFormSchema'
import type { PurchaseDetails, PurchaseItem } from '../types/purchase.types'

/** /purchasing/:purchaseId/receive */
export function ReceivePurchasePage() {
  const { purchaseId = '' } = useParams()
  const query = usePurchaseDetails(purchaseId)
  const purchase = query.data
  return (
    <PageContainer width="wide">
      <BackLink to={RECORD_PATHS.purchase(purchaseId)} label="Purchase" />
      {!purchase ? (
        <RecordLoadState query={query} recordLabel="purchase" backPath={ROUTE_PATHS.purchasing} backLabel="Back to purchasing" />
      ) : (
        <ReceivePurchaseContent purchase={purchase} />
      )}
    </PageContainer>
  )
}

function ReceivePurchaseContent({ purchase }: { purchase: PurchaseDetails }) {
  const navigate = useNavigate()
  const permissions = usePurchasePermissions()
  const mutation = useReceivePurchase(purchase.id)
  const submitting = useRef(false)
  const [step, setStep] = useState<'lines' | 'review'>('lines')
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ReceivePurchaseFormValues>({
    resolver: zodResolver(receivePurchaseFormSchema),
    defaultValues: getReceiveFormDefaults(purchase.purchaseItems),
  })
  const formLines = useWatch({ control: form.control, name: 'lines' })
  const summary = getReceiveSummary({ lines: formLines ?? [] })
  const itemsById = new Map(purchase.purchaseItems.map((item) => [item.id, item]))
  const canReceive = getAvailablePurchaseActions(purchase, permissions).receive
  const detailsPath = RECORD_PATHS.purchase(purchase.id)

  // The purchase is refetched after every attempt; keep each line's outstanding quantity current
  // (someone else may have received meanwhile), so the form validates against the latest figures.
  useEffect(() => {
    const lines = form.getValues('lines')
    lines.forEach((line, index) => {
      const item = purchase.purchaseItems.find((entry) => entry.id === line.purchaseItemId)
      const outstanding = item ? getOutstandingQuantity(item) : 0
      if (outstanding !== line.outstanding) form.setValue(`lines.${index}.outstanding`, outstanding)
    })
  }, [purchase, form])

  if (!canReceive) {
    return (
      <ErrorState
        title="Items cannot be received on this purchase"
        message={
          purchase.status === 'DRAFT'
            ? 'Confirm the purchase before receiving items.'
            : purchase.status === 'RECEIVED'
              ? 'Everything on this purchase has been received.'
              : purchase.status === 'CANCELLED'
                ? 'Cancelled purchases are not received.'
                : 'You do not have permission to receive purchases.'
        }
        actions={
          <Button variant="outline" asChild>
            <Link to={detailsPath}>Back to the purchase</Link>
          </Button>
        }
      />
    )
  }

  const review = form.handleSubmit(() => {
    setFormError(null)
    setStep('review')
  })

  async function confirm() {
    // A second click while the first request runs is ignored: a receipt is never recorded twice.
    if (submitting.current) return
    submitting.current = true
    setFormError(null)
    try {
      const result = await mutation.mutateAsync(toReceivePurchaseRequest(form.getValues()))
      toast.success(result.fullyReceived ? 'Purchase fully received' : 'Items received', {
        description: result.fullyReceived
          ? `${purchase.referenceNumber} is now marked as received.`
          : `${purchase.referenceNumber}: some items are still outstanding.`,
      })
      void navigate(detailsPath)
    } catch (error) {
      setStep('lines')
      if (!applyServerFieldErrors(error, form.setError, RECEIVE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    } finally {
      submitting.current = false
    }
  }

  const receiveAll = () => {
    form.getValues('lines').forEach((line, index) => {
      form.setValue(`lines.${index}.quantity`, String(line.outstanding), { shouldDirty: true })
    })
    void form.trigger('lines')
  }

  const linesError = form.formState.errors.lines?.root?.message ?? form.formState.errors.lines?.message
  const values = form.getValues()

  return (
    <>
      <PageHeader
        title={`Receive ${purchase.referenceNumber}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{purchase.vendor.name}</span>
            <PurchaseStatusBadge status={purchase.status} />
          </span>
        }
      />
      <FormErrorAlert message={formError} />

      {step === 'lines' ? (
        <form onSubmit={review} noValidate className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>What arrived</CardTitle>
              <CardDescription>
                Enter the quantity delivered for each line; leave a line empty if none of it arrived. Partial deliveries
                are fine: the rest stays outstanding.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button type="button" variant="outline" size="sm" onClick={receiveAll} disabled={mutation.isPending}>
                <ListChecks aria-hidden />
                Fill in everything outstanding
              </Button>
              {values.lines.map((line, index) => {
                const item = itemsById.get(line.purchaseItemId)
                return item ? (
                  <ReceiveLineFields
                    key={line.purchaseItemId}
                    index={index}
                    item={item}
                    control={form.control}
                    setValue={form.setValue}
                    disabled={mutation.isPending}
                  />
                ) : null
              })}
              {linesError ? (
                <p role="alert" className="text-sm text-destructive">
                  {linesError}
                </p>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Receipt</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <FormTextField
                  control={form.control}
                  name="documentReference"
                  label="Delivery note or invoice number"
                  optional
                  autoComplete="off"
                  maxLength={RECEIVE_FIELD_LIMITS.documentReference}
                  disabled={mutation.isPending}
                />
                <FormTextareaField
                  control={form.control}
                  name="notes"
                  label="Notes"
                  optional
                  rows={3}
                  maxLength={RECEIVE_FIELD_LIMITS.notes}
                  disabled={mutation.isPending}
                />
              </FieldGroup>
            </CardContent>
          </Card>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" asChild>
              <Link to={detailsPath}>Cancel</Link>
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              Review receipt
            </Button>
          </div>
        </form>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Confirm the receipt</CardTitle>
            <CardDescription>
              Recorded with your user name and the current time. A receipt cannot be edited or reversed here.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <DetailList
              columns={3}
              items={[
                { label: 'Lines received', value: formatCount(summary.lines) },
                { label: 'Assets to register', value: formatCount(summary.assets) },
                { label: 'Units added to stock', value: formatCount(summary.stockUnits) },
              ]}
            />
            <ul className="divide-y rounded-md border text-sm">
              {values.lines
                .filter((line) => getReceiveQuantity(line) > 0)
                .map((line) => {
                  const item = itemsById.get(line.purchaseItemId)
                  const quantity = getReceiveQuantity(line)
                  const serials = line.kind === 'asset' ? parseSerialNumbers(line.serialNumbers) : []
                  return (
                    <li key={line.purchaseItemId} className="px-3 py-2.5">
                      <p>
                        <span className="font-medium tabular-nums">{formatCount(quantity)}</span>
                        {item?.stockItem ? ` ${item.stockItem.unit}` : ''} × {item?.description}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {line.kind === 'asset'
                          ? `${formatCount(quantity)} new ${quantity === 1 ? 'asset' : 'assets'} in ${item?.assetCategory?.name ?? 'the category'}, status Available, condition New; ${serials.length > 0 ? `${serials.length} with a serial number` : 'no serial numbers entered'}.`
                          : `Added to the balance of ${item?.stockItem?.name ?? 'the stock item'} as a purchase receipt.`}
                      </p>
                    </li>
                  )
                })}
            </ul>
            <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
              Asset tags are generated by the system from each category’s tag prefix. New assets have no department,
              location or holder; assign them from the asset register.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setStep('lines')} disabled={mutation.isPending}>
                <ArrowLeft aria-hidden />
                Back
              </Button>
              <Button type="button" onClick={() => void confirm()} disabled={mutation.isPending}>
                {mutation.isPending ? <Spinner /> : null}
                {mutation.isPending ? 'Recording…' : 'Confirm receipt'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  )
}

interface ReceiveLineFieldsProps {
  index: number
  item: PurchaseItem
  control: Control<ReceivePurchaseFormValues>
  setValue: UseFormSetValue<ReceivePurchaseFormValues>
  disabled: boolean
}

function ReceiveLineFields({ index, item, control, setValue, disabled }: ReceiveLineFieldsProps) {
  const quantityText = useWatch({ control, name: `lines.${index}.quantity` })
  const outstanding = getOutstandingQuantity(item)
  const quantity = /^\d+$/.test(quantityText.trim()) ? Number(quantityText.trim()) : 0
  const isAsset = item.assetCategoryId !== null
  const unit = item.stockItem?.unit
  return (
    <fieldset className="space-y-3 rounded-lg border p-4" aria-label={item.description}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <legend className="font-medium">{item.description}</legend>
          <p className="text-xs text-muted-foreground">
            {isAsset
              ? `Assets · ${item.assetCategory?.name ?? 'Unknown category'}`
              : `Stock · ${item.stockItem?.name ?? ''} (${item.stockItem?.sku ?? ''})`}
          </p>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          Ordered {formatCount(item.quantity)} · received {formatCount(item.quantityReceived)} ·{' '}
          <span className="font-medium text-foreground">{formatCount(outstanding)} outstanding</span>
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-start">
        <FormTextField
          control={control}
          name={`lines.${index}.quantity`}
          label={`Receive now${unit ? ` (${unit})` : ''}`}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          disabled={disabled}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="justify-self-start sm:mt-7"
          onClick={() => setValue(`lines.${index}.quantity`, String(outstanding), { shouldValidate: true })}
          disabled={disabled}
        >
          All {formatCount(outstanding)}
        </Button>
      </div>
      {isAsset && quantity > 0 ? (
        <FormTextareaField
          control={control}
          name={`lines.${index}.serialNumbers`}
          label="Serial numbers"
          optional
          rows={Math.min(Math.max(quantity, 2), 8)}
          description={`One per line, in the order of the units (up to ${formatCount(quantity)}). Units without one are registered without a serial number.`}
          disabled={disabled}
        />
      ) : null}
    </fieldset>
  )
}
