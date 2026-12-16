/**
 * GET /api/reports/dashboard (requires reports.view), mirroring DashboardMetrics
 * in server/src/services/reportingService.ts (Stage 5.8.5).
 *
 * Current-state figures (asset counts and groupings, stock, open assignments,
 * maintenance workload, outstanding purchases, expiring warranties) ignore the
 * period. Activity figures (assignments created and returned, the maintenance
 * summary by reported date, the purchase summary by purchase date) use the
 * period when one is given, and cover all time otherwise.
 *
 * Decimal amounts arrive as strings with two decimals. The backend records no
 * currency. Status lists always contain every status, with zero counts.
 */
export interface DashboardMetrics {
  /** When the backend assembled the snapshot (ISO-8601). */
  generatedAt: string
  period: { dateFrom: string | null; dateTo: string | null }
  assets: {
    /** Every registered asset, in all statuses (retired and disposed included). */
    total: number
    byStatus: { status: string; count: number }[]
    byCondition: { condition: string; count: number }[]
    /** Only categories with assets, largest first. */
    byCategory: { categoryId: string; categoryName: string; count: number }[]
    /** Largest first. A null department groups assets held by no department. */
    byDepartment: { departmentId: string | null; departmentName: string | null; count: number }[]
    /** Warranties ending from today (UTC) to today + windowDays; expired ones are not counted. */
    expiringWarranties: { windowDays: number; count: number }
    value: {
      /** Sum of the recorded purchase costs only: not the value of the whole inventory. */
      totalValue: string
      coveredAssets: number
      totalAssets: number
      uncoveredAssets: number
      note: string
    }
  }
  stock: {
    totalItems: number
    totalQuantity: number
    /** Items at or below a minimum above zero; includes such items that are out of stock. */
    lowStockItems: number
    outOfStockItems: number
  }
  assignments: {
    /** Not yet returned, now. */
    openAssignments: number
    /** Assigned within the period. */
    assignmentsCreated: number
    /** Returned within the period. */
    assignmentsReturned: number
    totalActivity: number
  }
  maintenance: {
    /** Records reported within the period. */
    total: number
    byStatus: { status: string; count: number }[]
    totalRepairCost: string
    recordsWithCost: number
    /** Whole days converted to hours, for resolved records; null when none qualify. */
    avgResolutionHours: number | null
    /** Open now: Reported or In progress. */
    workload: {
      totalOpen: number
      reportedCount: number
      inProgressCount: number
      /** A null technician groups unassigned records. */
      byTechnician: { technician: string | null; openCount: number }[]
    }
  }
  purchases: {
    /** Purchases dated within the period, by status. */
    byStatus: { status: string; count: number; totalValue: string }[]
    /** Confirmed purchases with items still to be received, now. */
    outstanding: { purchaseCount: number; outstandingLineCount: number; outstandingQuantity: number }
  }
}

export interface DashboardPeriodRange {
  /** YYYY-MM-DD, inclusive; '' for no bound. */
  dateFrom: string
  dateTo: string
}
