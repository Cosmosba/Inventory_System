import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { useAssignAsset } from '../hooks/useAssignmentMutations'
import { toAssignAssetRequest, type AssignAssetFormValues } from '../schemas/assignAssetFormSchema'
import { formatRecipientName } from '../formatting/assignmentPresentation'
import type { Assignment } from '../types/assignment.types'
import { AssignAssetForm, type AssignableAsset } from './AssignAssetForm'

interface AssignAssetDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The asset to assign; when absent, the user picks an available asset. */
  asset?: AssignableAsset
  onAssigned?: (assignment: Assignment) => void
}

/** Assigns an asset to an employee (POST /api/assignments). */
export function AssignAssetDialog({ open, onOpenChange, asset, onAssigned }: AssignAssetDialogProps) {
  const mutation = useAssignAsset()

  async function save(values: AssignAssetFormValues) {
    const assignment = await mutation.mutateAsync(toAssignAssetRequest(values))
    toast.success('Asset assigned', {
      description: `${assignment.asset.assetTag} → ${formatRecipientName(assignment.employee)}`,
    })
    onOpenChange(false)
    onAssigned?.(assignment)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title="Assign asset"
      description="Issue an available asset to an employee. The asset’s status becomes Assigned until it is returned."
    >
      <AssignAssetForm
        asset={asset}
        onSubmit={save}
        onCancel={() => onOpenChange(false)}
        isPending={mutation.isPending}
      />
    </FormDialog>
  )
}
