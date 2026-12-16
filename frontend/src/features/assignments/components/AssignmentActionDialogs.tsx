import type { Assignment } from '../types/assignment.types'
import { ReturnAssetDialog } from './ReturnAssetDialog'

/** The assignment whose return is being recorded, if any. */
export type AssignmentReturnState = Assignment | null

export function AssignmentReturnDialogHost({ assignment, onClose }: { assignment: AssignmentReturnState; onClose: () => void }) {
  if (!assignment) return null
  return (
    <ReturnAssetDialog
      key={assignment.id}
      assignment={assignment}
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    />
  )
}
