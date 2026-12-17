import { StatusBadge } from '@/components/data-display/StatusBadge'
import { MAINTENANCE_STATUS_PRESENTATION } from '../formatting/maintenancePresentation'
import type { MaintenanceStatus } from '../types/maintenance.types'

export function MaintenanceStatusBadge({ status, className }: { status: MaintenanceStatus; className?: string }) {
  const presentation = MAINTENANCE_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}
