import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormDialog } from '@/components/forms/FormDialog'
import { FormDialogFooter } from '@/components/forms/FormDialogFooter'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormTextField } from '@/components/forms/FormTextField'
import { FieldGroup } from '@/components/ui/field'
import { getErrorMessage } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { useCreateVendor } from '../hooks/usePurchaseMutations'
import type { CreateVendorRequest, Vendor } from '../types/purchase.types'

/** Mirrors createSchema in server/src/controllers/vendorController.ts (the address is not asked for here). */
const vendorFormSchema = z.object({
  name: z.string().trim().min(1, 'Enter the vendor name.').max(200, 'Use at most 200 characters.'),
  contactName: z.string().trim().max(150, 'Use at most 150 characters.'),
  email: z
    .string()
    .trim()
    .max(255, 'Use at most 255 characters.')
    .refine((value) => value === '' || z.email().safeParse(value).success, 'Enter a valid email address.'),
  phone: z.string().trim().max(30, 'Use at most 30 characters.'),
})

type VendorFormValues = z.infer<typeof vendorFormSchema>
const VENDOR_FORM_FIELDS = ['name', 'contactName', 'email', 'phone'] as const

function toCreateVendorRequest(values: VendorFormValues): CreateVendorRequest {
  const contactName = toOptionalText(values.contactName)
  const email = toOptionalText(values.email)
  const phone = toOptionalText(values.phone)
  return {
    name: values.name.trim(),
    ...(contactName ? { contactName } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
  }
}

/** Adds a vendor (POST /api/vendors) without leaving the purchase form; the new vendor is selected. */
export function AddVendorDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (vendor: Vendor) => void
}) {
  const mutation = useCreateVendor()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<VendorFormValues>({
    resolver: zodResolver(vendorFormSchema),
    defaultValues: { name: '', contactName: '', email: '', phone: '' },
  })

  const submit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      const vendor = await mutation.mutateAsync(toCreateVendorRequest(values))
      toast.success('Vendor added', { description: vendor.name })
      onCreated(vendor)
      onOpenChange(false)
    } catch (error) {
      if (!applyServerFieldErrors(error, form.setError, VENDOR_FORM_FIELDS)) setFormError(getErrorMessage(error))
    }
  })

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title="Add vendor"
      description="The supplier the purchase is placed with. New vendors are active."
    >
      <form onSubmit={(event) => {
        // The dialog is rendered inside the purchase form; keep its submit from reaching that form.
        event.stopPropagation()
        void submit(event)
      }} noValidate className="space-y-6">
        <FormErrorAlert message={formError} />
        <FieldGroup>
          <FormTextField control={form.control} name="name" label="Vendor name" autoComplete="off" maxLength={200} disabled={mutation.isPending} />
          <FormTextField control={form.control} name="contactName" label="Contact person" optional autoComplete="off" maxLength={150} disabled={mutation.isPending} />
          <div className="grid gap-6 sm:grid-cols-2">
            <FormTextField control={form.control} name="email" label="Email" type="email" optional autoComplete="off" maxLength={255} disabled={mutation.isPending} />
            <FormTextField control={form.control} name="phone" label="Phone" type="tel" optional autoComplete="off" maxLength={30} disabled={mutation.isPending} />
          </div>
        </FieldGroup>
        <FormDialogFooter submitLabel="Add vendor" isPending={mutation.isPending} onCancel={() => onOpenChange(false)} />
      </form>
    </FormDialog>
  )
}
