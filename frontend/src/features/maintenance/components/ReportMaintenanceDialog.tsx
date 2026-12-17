import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { useOpenMaintenance } from '../hooks/useMaintenanceMutations'
import { useMaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { toOpenMaintenanceRequest, type ReportMaintenanceFormValues } from '../schemas/reportMaintenanceFormSchema'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { ReportMaintenanceForm, type MaintenanceAsset } from './ReportMaintenanceForm'

interface ReportMaintenanceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The asset to report; when absent, the user picks an available asset. */
  asset?: MaintenanceAsset
  onReported?: (record: MaintenanceRecord) => void
}

/** Opens a maintenance record for an available asset (POST /api/maintenance). */
export function ReportMaintenanceDialog({ open, onOpenChange, asset, onReported }: ReportMaintenanceDialogProps) {
  const mutation = useOpenMaintenance()
  const permissions = useMaintenancePermissions()

  async function save(values: ReportMaintenanceFormValues) {
    const record = await mutation.mutateAsync(toOpenMaintenanceRequest(values))
    toast.success('Maintenance reported', {
      description: `${record.asset.assetTag} is now under maintenance.`,
    })
    onOpenChange(false)
    onReported?.(record)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={mutation.isPending}
      title="Report maintenance"
      description="Record a problem with an asset and take it out of service until the work is done."
    >
      <ReportMaintenanceForm
        asset={asset}
        canAssignUser={permissions.assignUser}
        onSubmit={save}
        onCancel={() => onOpenChange(false)}
        isPending={mutation.isPending}
      />
    </FormDialog>
  )
}
