/**
 * Public entry point of the maintenance feature: the register and record
 * pages, the maintenance section of the asset page, and the "report
 * maintenance" dialog used by the dashboard.
 */
export { MaintenanceListPage } from './pages/MaintenanceListPage'
export { MaintenanceDetailsPage } from './pages/MaintenanceDetailsPage'
export { AssetMaintenanceSection } from './components/AssetMaintenanceSection'
export { ReportMaintenanceDialog } from './components/ReportMaintenanceDialog'
export { useMaintenancePermissions } from './hooks/useMaintenancePermissions'
export { MAINTENANCE_STATUS_PRESENTATION } from './formatting/maintenancePresentation'
export { MAINTENANCE_STATUSES, type MaintenanceStatus } from './types/maintenance.types'
