import type { Employee } from '../types/employee.types'
import { EmployeeFormDialog } from './EmployeeFormDialog'
import { EmployeeStatusDialog } from './EmployeeStatusDialog'
import { EmployeeTransferDialog } from './EmployeeTransferDialog'

/** An action on an existing employee that opens a dialog. */
export type EmployeeActionKind = 'edit' | 'status' | 'transfer'

export type EmployeeActionState = { kind: EmployeeActionKind; employee: Employee } | null

interface EmployeeActionDialogsProps {
  action: EmployeeActionState
  onClose: () => void
}

/** Renders the dialog for the chosen employee action (from a table row or the details page). */
export function EmployeeActionDialogs({ action, onClose }: EmployeeActionDialogsProps) {
  const close = (open: boolean) => {
    if (!open) onClose()
  }
  if (!action) return null
  switch (action.kind) {
    case 'edit':
      return <EmployeeFormDialog open onOpenChange={close} employee={action.employee} />
    case 'status':
      return <EmployeeStatusDialog open onOpenChange={close} employee={action.employee} />
    case 'transfer':
      return <EmployeeTransferDialog open onOpenChange={close} employee={action.employee} />
  }
}
