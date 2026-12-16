import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { useCreateEmployee, useUpdateEmployee } from '../hooks/useEmployeeMutations'
import {
  toCreateEmployeeRequest,
  toUpdateEmployeeRequest,
  type EmployeeFormValues,
} from '../schemas/employeeFormSchema'
import type { Employee, EmployeeDetails } from '../types/employee.types'
import { EmployeeForm } from './EmployeeForm'

interface EmployeeFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this employee; register a new one when absent. */
  employee?: Employee
  onSaved?: (employee: EmployeeDetails) => void
}

/** Register or edit an employee in a dialog. */
export function EmployeeFormDialog({ open, onOpenChange, employee, onSaved }: EmployeeFormDialogProps) {
  const createMutation = useCreateEmployee()
  const updateMutation = useUpdateEmployee(employee?.id ?? '')
  const isPending = createMutation.isPending || updateMutation.isPending

  async function save(values: EmployeeFormValues) {
    let saved: EmployeeDetails
    if (employee) {
      const changes = toUpdateEmployeeRequest(employee, values)
      if (Object.keys(changes).length === 0) {
        toast.info('No changes to save.')
        onOpenChange(false)
        return
      }
      saved = await updateMutation.mutateAsync(changes)
      toast.success('Employee updated', { description: formatPersonName(saved) })
    } else {
      saved = await createMutation.mutateAsync(toCreateEmployeeRequest(values))
      toast.success('Employee registered', { description: formatPersonName(saved) })
    }
    onOpenChange(false)
    onSaved?.(saved)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={isPending}
      title={employee ? 'Edit employee' : 'Register employee'}
      description={
        employee
          ? `Change the details of ${formatPersonName(employee)}. Status and department have their own actions.`
          : 'New employees are registered with the status Active.'
      }
    >
      <EmployeeForm employee={employee} onSubmit={save} onCancel={() => onOpenChange(false)} isPending={isPending} />
    </FormDialog>
  )
}
