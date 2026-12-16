import { useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Boxes, Monitor, Plus, Trash2 } from 'lucide-react'
import { useFieldArray, useForm, useWatch, type Control, type UseFormSetValue } from 'react-hook-form'
import { Link } from 'react-router'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import type { LookupOption } from '@/components/forms/LookupCombobox'
import { FormTextField } from '@/components/forms/FormTextField'
import { FormTextareaField } from '@/components/forms/FormTextareaField'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { AssetCategoryCombobox } from '@/features/assets'
import { StockItemCombobox } from '@/features/stock'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import type { PurchasePermissions } from '../hooks/usePurchasePermissions'
import { getLineKind, type PurchaseLineKind } from '../rules/purchaseRules'
import {
  PURCHASE_FIELD_LIMITS,
  PURCHASE_FORM_FIELDS,
  getEmptyPurchaseLine,
  getLineTotal,
  getPurchaseFormDefaults,
  getPurchaseTotal,
  purchaseFormSchema,
  type PurchaseFormValues,
} from '../schemas/purchaseFormSchema'
import type { Purchase } from '../types/purchase.types'
import { AddVendorDialog } from './AddVendorDialog'
import { VendorCombobox } from './VendorComboboxes'

const LINE_KIND_TEXT: Record<PurchaseLineKind, { label: string; hint: string }> = {
  asset: {
    label: 'Asset line',
    hint: 'Individually tracked equipment. Receiving registers one asset per unit, named after the description.',
  },
  stock: {
    label: 'Stock line',
    hint: 'Consumables counted by quantity. Receiving adds the units to the stock item’s balance.',
  },
}

/** The backend reports a duplicate reference number as a 409 without field details; it is shown on the field. */
function isDuplicateReferenceError(error: unknown): boolean {
  return isApiError(error) && error.status === 409 && /reference/i.test(error.message) && /exist/i.test(error.message)
}

interface PurchaseFormProps {
  /** The purchase being edited; absent when creating one. */
  purchase?: Purchase
  permissions: PurchasePermissions
  onSubmit: (values: PurchaseFormValues) => Promise<void>
  cancelPath: string
  isPending: boolean
  submitLabel: string
}

/**
 * The purchase order form. A DRAFT can be changed entirely; a CONFIRMED
 * purchase only in its document reference and notes (the backend rejects
 * other changes), so the rest is shown read-only.
 */
export function PurchaseForm({ purchase, permissions, onSubmit, cancelPath, isPending, submitLabel }: PurchaseFormProps) {
  const headerLocked = purchase !== undefined && purchase.status !== 'DRAFT'
  const defaultLineKind: PurchaseLineKind = permissions.assetLines ? 'asset' : 'stock'
  const [formError, setFormError] = useState<string | null>(null)
  const [isAddingVendor, setIsAddingVendor] = useState(false)
  const [addedVendor, setAddedVendor] = useState<LookupOption | null>(null)
  const form = useForm<PurchaseFormValues>({
    resolver: zodResolver(purchaseFormSchema),
    defaultValues: getPurchaseFormDefaults(purchase, defaultLineKind),
  })
  const lines = useFieldArray({ control: form.control, name: 'items' })
  const watchedItems = useWatch({ control: form.control, name: 'items' })
  const total = getPurchaseTotal(watchedItems ?? [])
  const itemsError = form.formState.errors.items?.root?.message ?? form.formState.errors.items?.message

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await onSubmit(values)
    } catch (error) {
      if (isDuplicateReferenceError(error) && isApiError(error)) {
        form.setError('referenceNumber', { type: 'server', message: error.message })
        return
      }
      if (!applyServerFieldErrors(error, form.setError, PURCHASE_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  const vendorSelected: LookupOption | null =
    addedVendor ?? (purchase ? { value: purchase.vendor.id, label: purchase.vendor.name } : null)

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />

      <Card>
        <CardHeader>
          <CardTitle>Order</CardTitle>
          <CardDescription>
            {headerLocked
              ? 'This purchase is confirmed: its reference, vendor, date and lines can no longer be changed.'
              : 'The purchase order as agreed with the vendor.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            {headerLocked && purchase ? (
              <div className="grid gap-3 rounded-md border bg-muted/40 px-3 py-2.5 text-sm sm:grid-cols-3">
                <ReadOnly label="Reference">{purchase.referenceNumber}</ReadOnly>
                <ReadOnly label="Vendor">{purchase.vendor.name}</ReadOnly>
                <ReadOnly label="Purchase date">{formatCalendarDate(purchase.purchaseDate)}</ReadOnly>
              </div>
            ) : (
              <>
                <div className="grid gap-6 sm:grid-cols-2">
                  <FormTextField
                    control={form.control}
                    name="referenceNumber"
                    label="Purchase order reference"
                    description="Unique, e.g. the PO number."
                    autoComplete="off"
                    maxLength={PURCHASE_FIELD_LIMITS.referenceNumber}
                    disabled={isPending}
                  />
                  <FormTextField
                    control={form.control}
                    name="purchaseDate"
                    label="Purchase date"
                    type="date"
                    disabled={isPending}
                  />
                </div>
                <FormControlField
                  control={form.control}
                  name="vendorId"
                  label="Vendor"
                  description="Only active vendors can be chosen."
                  render={({ id, field, invalid, describedBy }) => (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <VendorCombobox
                        id={id}
                        activeOnly
                        value={field.value as string}
                        onSelect={(option) => field.onChange(option?.value ?? '')}
                        onBlur={field.onBlur}
                        triggerRef={field.ref}
                        selectedOption={vendorSelected}
                        disabled={isPending}
                        aria-invalid={invalid || undefined}
                        aria-describedby={describedBy}
                        className="sm:flex-1"
                      />
                      {permissions.createVendor ? (
                        <Button type="button" variant="outline" onClick={() => setIsAddingVendor(true)} disabled={isPending}>
                          <Plus aria-hidden />
                          New vendor
                        </Button>
                      ) : null}
                    </div>
                  )}
                />
              </>
            )}
            <FormTextField
              control={form.control}
              name="documentReference"
              label="Document reference"
              optional
              description="e.g. the vendor’s quotation or invoice number."
              autoComplete="off"
              maxLength={PURCHASE_FIELD_LIMITS.documentReference}
              disabled={isPending}
            />
            <FormTextareaField
              control={form.control}
              name="notes"
              label="Notes"
              optional
              rows={3}
              maxLength={PURCHASE_FIELD_LIMITS.notes}
              disabled={isPending}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lines</CardTitle>
          <CardDescription>
            {headerLocked
              ? 'Lines are fixed once a purchase is confirmed.'
              : 'Each line is either equipment registered as assets on receipt, or a stock item. Saving replaces all lines.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {headerLocked && purchase ? (
            <ul className="divide-y rounded-md border">
              {purchase.purchaseItems.map((item) => (
                <li key={item.id} className="flex flex-col gap-1 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="font-medium">{item.description}</span>{' '}
                    <span className="text-muted-foreground">
                      · {getLineKind(item) === 'asset' ? item.assetCategory?.name : item.stockItem?.name}
                    </span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatCount(item.quantity)} × {formatAmount(item.unitCost)} = {formatAmount(item.totalCost)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <>
              {lines.fields.map((field, index) => (
                <PurchaseLineFields
                  key={field.id}
                  index={index}
                  control={form.control}
                  setValue={form.setValue}
                  purchase={purchase}
                  permissions={permissions}
                  disabled={isPending}
                  canRemove={lines.fields.length > 1}
                  onRemove={() => lines.remove(index)}
                  lineTotal={watchedItems?.[index] ? getLineTotal(watchedItems[index]) : null}
                />
              ))}
              {itemsError ? (
                <p role="alert" className="text-sm text-destructive">
                  {itemsError}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {permissions.assetLines ? (
                  <Button type="button" variant="outline" onClick={() => lines.append(getEmptyPurchaseLine('asset'))} disabled={isPending}>
                    <Monitor aria-hidden />
                    Add asset line
                  </Button>
                ) : null}
                {permissions.stockLines ? (
                  <Button type="button" variant="outline" onClick={() => lines.append(getEmptyPurchaseLine('stock'))} disabled={isPending}>
                    <Boxes aria-hidden />
                    Add stock line
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </CardContent>
        <CardFooter className="justify-end border-t">
          <p className="text-sm">
            <span className="text-muted-foreground">Total{headerLocked ? '' : ' (calculated when saved)'}: </span>
            <span className="text-base font-semibold tabular-nums">
              {formatAmount(headerLocked && purchase ? purchase.totalAmount : total)}
            </span>
          </p>
        </CardFooter>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" asChild>
          <Link to={cancelPath} aria-disabled={isPending}>
            Cancel
          </Link>
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? <Spinner /> : null}
          {isPending ? 'Saving…' : submitLabel}
        </Button>
      </div>

      {isAddingVendor ? (
        <AddVendorDialog
          open
          onOpenChange={setIsAddingVendor}
          onCreated={(vendor) => {
            setAddedVendor({ value: vendor.id, label: vendor.name })
            form.setValue('vendorId', vendor.id, { shouldValidate: true, shouldDirty: true })
          }}
        />
      ) : null}
    </form>
  )
}

function ReadOnly({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="font-medium">{children}</span>
    </p>
  )
}

interface PurchaseLineFieldsProps {
  index: number
  control: Control<PurchaseFormValues>
  setValue: UseFormSetValue<PurchaseFormValues>
  purchase?: Purchase
  permissions: PurchasePermissions
  disabled: boolean
  canRemove: boolean
  onRemove: () => void
  lineTotal: number | null
}

function PurchaseLineFields({
  index,
  control,
  setValue,
  purchase,
  permissions,
  disabled,
  canRemove,
  onRemove,
  lineTotal,
}: PurchaseLineFieldsProps) {
  const kind = useWatch({ control, name: `items.${index}.kind` })
  const description = useWatch({ control, name: `items.${index}.description` })
  const text = LINE_KIND_TEXT[kind]
  const original = purchase?.purchaseItems
  const categoryOption = (id: string): LookupOption | null => {
    const match = original?.find((item) => item.assetCategory?.id === id)?.assetCategory
    return match ? { value: match.id, label: match.name } : null
  }
  const stockOption = (id: string): LookupOption | null => {
    const match = original?.find((item) => item.stockItem?.id === id)?.stockItem
    return match ? { value: match.id, label: match.name, description: match.sku } : null
  }
  const kindAllowed = kind === 'asset' ? permissions.assetLines : permissions.stockLines

  return (
    <fieldset className="space-y-4 rounded-lg border p-4" aria-label={`Line ${index + 1}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <legend className="text-sm font-medium">
            Line {index + 1} · {text.label}
          </legend>
          <p className="text-xs text-muted-foreground">{text.hint}</p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          disabled={disabled || !canRemove}
          aria-label={`Remove line ${index + 1}`}
          title={canRemove ? undefined : 'A purchase needs at least one line'}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {kind === 'asset' ? (
          <FormControlField
            control={control}
            name={`items.${index}.assetCategoryId`}
            label="Asset category"
            description="Only categories of individually tracked assets."
            render={({ id, field, invalid, describedBy }) => (
              <AssetCategoryCombobox
                id={id}
                value={field.value as string}
                onSelect={(option) => field.onChange(option?.value ?? '')}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                selectedOption={categoryOption(field.value as string)}
                disabled={disabled || !kindAllowed}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        ) : (
          <FormControlField
            control={control}
            name={`items.${index}.stockItemId`}
            label="Stock item"
            render={({ id, field, invalid, describedBy }) => (
              <StockItemCombobox
                id={id}
                value={field.value as string}
                onSelect={(option) => {
                  field.onChange(option?.value ?? '')
                  if (option && description.trim() === '') {
                    setValue(`items.${index}.description`, option.label, { shouldValidate: true })
                  }
                }}
                onBlur={field.onBlur}
                triggerRef={field.ref}
                selectedOption={stockOption(field.value as string)}
                disabled={disabled || !kindAllowed}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
              />
            )}
          />
        )}
        <FormTextField
          control={control}
          name={`items.${index}.description`}
          label="Description"
          description={kind === 'asset' ? 'Becomes the name of each asset, e.g. Dell Latitude 5440.' : undefined}
          autoComplete="off"
          maxLength={PURCHASE_FIELD_LIMITS.description}
          disabled={disabled}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormTextField
          control={control}
          name={`items.${index}.quantity`}
          label="Quantity ordered"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
        />
        <FormTextField
          control={control}
          name={`items.${index}.unitCost`}
          label="Unit cost"
          description="Amount only, no currency symbol."
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
        />
        <div className="flex flex-col justify-start gap-2">
          <span className="text-sm font-medium">Line total</span>
          <span className="flex h-9 items-center text-sm tabular-nums" aria-live="polite">
            {lineTotal === null ? <span className="text-muted-foreground">—</span> : formatAmount(lineTotal)}
          </span>
        </div>
      </div>
    </fieldset>
  )
}
