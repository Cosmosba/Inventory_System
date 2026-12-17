import type { ComponentType } from 'react'
import {
  AssetsByCategoryPreview,
  AssetsByDepartmentPreview,
  AssetsByLocationPreview,
  AssetSummaryPreview,
  AssetValuePreview,
  ExpiringWarrantiesPreview,
} from './AssetReportPreviews'
import { AssetLifecyclePreview } from './AssetLifecyclePreview'
import {
  AssignmentSummaryPreview,
  MaintenanceSummaryPreview,
  MaintenanceWorkloadPreview,
  OutstandingPurchasesPreview,
  PurchasesByVendorPreview,
  PurchaseSummaryPreview,
  StockMovementsPreview,
  StockSummaryPreview,
} from './OperationsReportPreviews'
import type { ReportPreviewProps } from './previewSupport'

/** The on-screen view of each catalogue report that has a read endpoint. */
const PREVIEWS: Record<string, ComponentType<ReportPreviewProps>> = {
  'asset-summary': AssetSummaryPreview,
  'assets-by-category': AssetsByCategoryPreview,
  'assets-by-department': AssetsByDepartmentPreview,
  'assets-by-location': AssetsByLocationPreview,
  'expiring-warranties': ExpiringWarrantiesPreview,
  'asset-value': AssetValuePreview,
  'asset-lifecycle': AssetLifecyclePreview,
  assignments: AssignmentSummaryPreview,
  'maintenance-summary': MaintenanceSummaryPreview,
  'maintenance-workload': MaintenanceWorkloadPreview,
  'stock-summary': StockSummaryPreview,
  'stock-movements': StockMovementsPreview,
  'purchases-summary': PurchaseSummaryPreview,
  'outstanding-purchases': OutstandingPurchasesPreview,
  'purchases-by-vendor': PurchasesByVendorPreview,
}

export function ReportPreview(props: ReportPreviewProps) {
  const Preview = PREVIEWS[props.report.id]
  return Preview ? <Preview {...props} /> : null
}
