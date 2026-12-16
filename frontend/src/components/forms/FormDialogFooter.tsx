import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

interface FormDialogFooterProps {
  submitLabel: string
  pendingLabel?: string
  isPending: boolean
  onCancel: () => void
  /** E.g. while nothing has been changed in an edit form. */
  submitDisabled?: boolean
}

/** Cancel and submit buttons at the bottom of a form inside a FormDialog. */
export function FormDialogFooter({
  submitLabel,
  pendingLabel = 'Saving…',
  isPending,
  onCancel,
  submitDisabled = false,
}: FormDialogFooterProps) {
  return (
    <DialogFooter className="pt-2">
      <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
        Cancel
      </Button>
      <Button type="submit" disabled={isPending || submitDisabled}>
        {isPending ? <Spinner /> : null}
        {isPending ? pendingLabel : submitLabel}
      </Button>
    </DialogFooter>
  )
}
