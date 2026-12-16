import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utilities/classNames'

interface FormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  /** While a save is in progress the dialog cannot be dismissed. */
  isPending?: boolean
  /** 'wide' suits forms with two-column sections (e.g. asset registration). */
  size?: 'default' | 'wide'
  /** The form. It is unmounted when the dialog closes, so each opening starts fresh. */
  children: ReactNode
}

/** A dialog that holds a create/edit form. */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  isPending = false,
  size = 'default',
  children,
}: FormDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isPending) return
        onOpenChange(nextOpen)
      }}
    >
      <DialogContent
        className={cn('max-h-[90svh] overflow-y-auto', size === 'wide' ? 'sm:max-w-2xl' : 'sm:max-w-lg')}
        showCloseButton={!isPending}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
