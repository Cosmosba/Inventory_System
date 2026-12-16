import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { useCreateDepartment, useUpdateDepartment } from '../hooks/useSaveDepartment'
import {
  toCreateDepartmentRequest,
  toUpdateDepartmentRequest,
  type DepartmentFormValues,
} from '../schemas/departmentFormSchema'
import type { Department, DepartmentDetails } from '../types/department.types'
import { DepartmentForm } from './DepartmentForm'

interface DepartmentFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this department; create a new one when absent. */
  department?: Department
  onSaved?: (department: DepartmentDetails) => void
}

/** Create or edit a department in a dialog. */
export function DepartmentFormDialog({ open, onOpenChange, department, onSaved }: DepartmentFormDialogProps) {
  const createMutation = useCreateDepartment()
  const updateMutation = useUpdateDepartment(department?.id ?? '')
  const isPending = createMutation.isPending || updateMutation.isPending

  async function save(values: DepartmentFormValues) {
    let saved: DepartmentDetails
    if (department) {
      const changes = toUpdateDepartmentRequest(department, values)
      if (Object.keys(changes).length === 0) {
        toast.info('No changes to save.')
        onOpenChange(false)
        return
      }
      saved = await updateMutation.mutateAsync(changes)
      toast.success('Department updated', { description: saved.name })
    } else {
      saved = await createMutation.mutateAsync(toCreateDepartmentRequest(values))
      toast.success('Department created', { description: `${saved.name} (${saved.code})` })
    }
    onOpenChange(false)
    onSaved?.(saved)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={isPending}
      title={department ? 'Edit department' : 'Add department'}
      description={
        department
          ? `Change the details of ${department.name}. Employees and locations in the department are not affected.`
          : 'Departments group employees and locations. The code must be unique.'
      }
    >
      <DepartmentForm
        department={department}
        onSubmit={save}
        onCancel={() => onOpenChange(false)}
        isPending={isPending}
      />
    </FormDialog>
  )
}
