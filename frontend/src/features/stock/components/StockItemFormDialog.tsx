import { useState, type ReactNode } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, type UseFormSetError } from 'react-hook-form'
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
import { formatCount } from '@/lib/formatting/numberFormatting'
import { adjustStock } from '../api/stockApi'
import { refreshAfterStockChange, useCreateStockItem, useUpdateStockItem } from '../hooks/useStockMutations'
import { useStockPermissions } from '../hooks/useStockPermissions'
import {
  STOCK_ITEM_FIELD_LIMITS,
  STOCK_ITEM_FORM_FIELDS,
  createStockItemFormSchema,
  getOpeningQuantity,
  getStockItemFormDefaults,
  toCreateStockItemRequest,
  toUpdateStockItemRequest,
  type StockItemFormValues,
} from '../schemas/stockItemFormSchema'
import type { StockItem } from '../types/stock.types'
import { StockCategoryCombobox } from './StockLookupComboboxes'

/** Reference recorded on the adjustment that sets a new item's opening balance. */
export const OPENING_BALANCE_REFERENCE = 'Opening balance'

/** The backend reports a duplicate SKU as a 409 without field details; it is shown on the SKU field. */
function applyDuplicateSkuError(error: unknown, setError: UseFormSetError<StockItemFormValues>): boolean {
  if (isApiError(error) && error.status === 409 && /sku/i.test(error.message)) {
    setError('sku', { type: 'server', message: error.message })
    return true
  }
  return false
}

function ReadOnlyValue({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm">
      <p>
        <span className="text-muted-foreground">{label}: </span>
        <span className="font-medium">{children}</span>
      </p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}

interface StockItemFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this item; create a new one when absent. */
  item?: StockItem
  onSaved?: (item: StockItem) => void
}

/**
 * Creates or edits a stock item. Neither request carries a quantity. When
 * creating, an opening balance may be entered: it is recorded afterwards as
 * a positive adjustment (the backend's operation for setting a balance),
 * so it appears in the movement ledger like every other change.
 */
export function StockItemFormDialog({ open, onOpenChange, item, onSaved }: StockItemFormDialogProps) {
  const queryClient = useQueryClient()
  const permissions = useStockPermissions()
  const createMutation = useCreateStockItem()
  const updateMutation = useUpdateStockItem(item?.id ?? '')
  const openingMutation = useMutation({
    mutationFn: ({ stockItemId, quantity }: { stockItemId: string; quantity: number }) =>
      adjustStock(stockItemId, { quantity, reference: OPENING_BALANCE_REFERENCE }),
    onSettled: () => refreshAfterStockChange(queryClient),
  })
  const isEdit = item !== undefined
  const canRecordOpening = !isEdit && permissions.movement.adjust
  const isPending = createMutation.isPending || updateMutation.isPending || openingMutation.isPending
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<StockItemFormValues>({
    resolver: zodResolver(createStockItemFormSchema(isEdit ? 'edit' : 'create')),
    defaultValues: getStockItemFormDefaults(item),
  })

  async function save(values: StockItemFormValues) {
    if (item) {
      const changes = toUpdateStockItemRequest(item, values)
      if (Object.keys(changes).length === 0) {
        toast.info('No changes to save.')
        onOpenChange(false)
        return
      }
      const saved = await updateMutation.mutateAsync(changes)
      toast.success('Stock item updated', { description: `${saved.sku} · ${saved.name}` })
      onOpenChange(false)
      onSaved?.(saved)
      return
    }

    const created = await createMutation.mutateAsync(toCreateStockItemRequest(values))
    const opening = canRecordOpening ? getOpeningQuantity(values) : 0
    if (opening > 0) {
      try {
        await openingMutation.mutateAsync({ stockItemId: created.id, quantity: opening })
        toast.success('Stock item created', {
          description: `${created.sku} · opening balance of ${formatCount(opening)} ${created.unit} recorded`,
        })
      } catch (error) {
        // The item exists; only the opening balance is missing. Say so plainly.
        toast.error('Stock item created, but the opening balance was not recorded', {
          description: `${getErrorMessage(error)} Record it with Adjust on the item's page.`,
        })
      }
    } else {
      toast.success('Stock item created', { description: `${created.sku} · ${created.name}` })
    }
    onOpenChange(false)
    onSaved?.(created)
  }

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await save(values)
    } catch (error) {
      if (applyDuplicateSkuError(error, form.setError)) return
      if (!applyServerFieldErrors(error, form.setError, STOCK_ITEM_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={isPending}
      title={isEdit ? 'Edit stock item' : 'New stock item'}
      description={
        isEdit
          ? 'Change the item’s details. The quantity in stock changes only through receipts, issues, returns, adjustments and disposals.'
          : 'Consumables and spare parts counted by quantity. Individually tracked equipment is registered as assets instead.'
      }
    >
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <FormTextField
            control={form.control}
            name="name"
            label="Item name"
            autoComplete="off"
            maxLength={STOCK_ITEM_FIELD_LIMITS.name}
            disabled={isPending}
          />
          {isEdit ? (
            <ReadOnlyValue label="SKU" note="The SKU identifies the item and cannot be changed.">
              <span className="font-mono">{item.sku}</span>
            </ReadOnlyValue>
          ) : (
            <FormTextField
              control={form.control}
              name="sku"
              label="SKU"
              description="A unique code for the item, such as TONER-HP-26A. It is saved in capitals and cannot be changed later."
              autoComplete="off"
              maxLength={STOCK_ITEM_FIELD_LIMITS.sku}
              className="font-mono uppercase"
              disabled={isPending}
            />
          )}
          {permissions.viewCategories ? (
            <FormControlField
              control={form.control}
              name="categoryId"
              label="Category"
              optional
              description="Only categories of quantity-managed items are listed."
              render={({ id, field, invalid, describedBy }) => (
                <StockCategoryCombobox
                  id={id}
                  value={field.value}
                  onSelect={(option) => field.onChange(option?.value ?? '')}
                  onBlur={field.onBlur}
                  triggerRef={field.ref}
                  selectedOption={item?.category ? { value: item.category.id, label: item.category.name } : null}
                  noneLabel="No category"
                  placeholder="No category"
                  disabled={isPending}
                  aria-invalid={invalid || undefined}
                  aria-describedby={describedBy}
                />
              )}
            />
          ) : item?.category ? (
            <ReadOnlyValue label="Category" note="Changing it requires permission to view asset categories.">
              {item.category.name}
            </ReadOnlyValue>
          ) : null}
          <div className="grid gap-6 sm:grid-cols-2">
            <FormTextField
              control={form.control}
              name="unit"
              label="Unit"
              description="How the item is counted, e.g. piece, box, metre."
              autoComplete="off"
              maxLength={STOCK_ITEM_FIELD_LIMITS.unit}
              disabled={isPending}
            />
            <FormTextField
              control={form.control}
              name="minimumQuantity"
              label="Minimum quantity"
              description="At or below this the item is shown as low stock. 0 for no minimum."
              inputMode="numeric"
              autoComplete="off"
              disabled={isPending}
            />
          </div>
          {isEdit ? (
            <ReadOnlyValue
              label="In stock"
              note="Use Issue, Return, Adjust or Dispose on the item's page to change the quantity."
            >
              {formatCount(item.currentQuantity)} {item.unit}
            </ReadOnlyValue>
          ) : canRecordOpening ? (
            <FormTextField
              control={form.control}
              name="openingQuantity"
              label="Opening balance"
              optional
              description="Units already on hand. Recorded as an adjustment in the movement history once the item is created."
              inputMode="numeric"
              autoComplete="off"
              disabled={isPending}
            />
          ) : (
            <p className="rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
              New items start with 0 in stock. Units are added by receiving purchases, returns or adjustments.
            </p>
          )}
          <FormTextareaField
            control={form.control}
            name="notes"
            label="Notes"
            optional
            rows={3}
            maxLength={STOCK_ITEM_FIELD_LIMITS.notes}
            disabled={isPending}
          />
        </FieldGroup>
        <FormDialogFooter
          submitLabel={isEdit ? 'Save changes' : 'Create item'}
          isPending={isPending}
          onCancel={() => onOpenChange(false)}
        />
      </form>
    </FormDialog>
  )
}
