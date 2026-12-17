import { useRef } from 'react'
import { toast } from 'sonner'
import { ConfirmationDialog } from '@/components/feedback/ConfirmationDialog'
import { getErrorMessage } from '@/lib/api/apiError'
import { useUpdateMaintenance } from '../hooks/useMaintenanceMutations'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { CancelMaintenanceDialog } from './CancelMaintenanceDialog'
import { EditMaintenanceDialog } from './EditMaintenanceDialog'
import { MaintenanceRecordSummary } from './MaintenanceRecordSummary'
import { ResolveMaintenanceDialog } from './ResolveMaintenanceDialog'

export type MaintenanceActionKind = 'edit' | 'start' | 'resolve' | 'cancel'

export type MaintenanceActionState = { kind: MaintenanceActionKind; record: MaintenanceRecord } | null

/** The dialog of the chosen action on a record; nothing when no action is chosen. */
export function MaintenanceActionDialogs({ action, onClose }: { action: MaintenanceActionState; onClose: () => void }) {
  if (!action) return null
  const props = {
    record: action.record,
    open: true,
    onOpenChange: (open: boolean) => {
      if (!open) onClose()
    },
  }
  switch (action.kind) {
    case 'edit':
      return <EditMaintenanceDialog key={action.record.id} {...props} />
    case 'start':
      return <StartMaintenanceDialog key={action.record.id} {...props} />
    case 'resolve':
      return <ResolveMaintenanceDialog key={action.record.id} {...props} />
    case 'cancel':
      return <CancelMaintenanceDialog key={action.record.id} {...props} />
  }
}

/** REPORTED → IN_PROGRESS (PATCH /api/maintenance/:id with status IN_PROGRESS); the backend sets the start date. */
function StartMaintenanceDialog({
  record,
  open,
  onOpenChange,
}: {
  record: MaintenanceRecord
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const mutation = useUpdateMaintenance(record.id)
  const submitting = useRef(false)

  async function start() {
    if (submitting.current) return
    submitting.current = true
    try {
      await mutation.mutateAsync({ status: 'IN_PROGRESS' })
      toast.success('Work started', { description: `${record.asset.assetTag} is now in progress.` })
      onOpenChange(false)
    } catch (error) {
      toast.error('Work could not be started', { description: getErrorMessage(error) })
      onOpenChange(false)
    } finally {
      submitting.current = false
    }
  }

  return (
    <ConfirmationDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Start work on this record?"
      description={
        <>
          <MaintenanceRecordSummary record={record} /> The record becomes In progress and today is recorded as its
          start date. This cannot be undone.
        </>
      }
      confirmLabel="Start work"
      isPending={mutation.isPending}
      onConfirm={() => void start()}
    />
  )
}
