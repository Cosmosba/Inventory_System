import type { DashboardMetrics } from '@/features/dashboard/types/dashboard.types'

/**
 * GET /api/reports/dashboard responses, shaped like getDashboardMetrics in
 * server/src/services/reportingService.ts. Fixtures for MOCKED tests only.
 */
export const DASHBOARD_METRICS: DashboardMetrics = {
  generatedAt: '2026-12-16T09:30:00.000Z',
  period: { dateFrom: null, dateTo: null },
  assets: {
    total: 412,
    byStatus: [
      { status: 'AVAILABLE', count: 120 },
      { status: 'ASSIGNED', count: 251 },
      { status: 'UNDER_MAINTENANCE', count: 9 },
      { status: 'RETIRED', count: 28 },
      { status: 'DISPOSED', count: 4 },
    ],
    byCondition: [
      { condition: 'NEW', count: 40 },
      { condition: 'GOOD', count: 300 },
      { condition: 'FAIR', count: 50 },
      { condition: 'POOR', count: 15 },
      { condition: 'DAMAGED', count: 7 },
    ],
    byCategory: [
      { categoryId: 'cat-laptops', categoryName: 'Laptops', count: 180 },
      { categoryId: 'cat-desktops', categoryName: 'Desktops', count: 90 },
      { categoryId: 'cat-monitors', categoryName: 'Monitors', count: 60 },
      { categoryId: 'cat-printers', categoryName: 'Printers', count: 30 },
      { categoryId: 'cat-servers', categoryName: 'Servers', count: 20 },
      { categoryId: 'cat-phones', categoryName: 'Phones', count: 12 },
      { categoryId: 'cat-tablets', categoryName: 'Tablets', count: 10 },
      { categoryId: 'cat-switches', categoryName: 'Switches', count: 6 },
      { categoryId: 'cat-routers', categoryName: 'Routers', count: 4 },
    ],
    byDepartment: [
      { departmentId: 'dept-it', departmentName: 'Information Technology', count: 200 },
      { departmentId: null, departmentName: null, count: 150 },
      { departmentId: 'dept-fin', departmentName: 'Finance', count: 62 },
    ],
    expiringWarranties: { windowDays: 30, count: 7 },
    value: {
      totalValue: '284500.50',
      coveredAssets: 230,
      totalAssets: 412,
      uncoveredAssets: 182,
      note: 'totalValue reflects only assets with a recorded purchaseCost and does not represent the full inventory value.',
    },
  },
  stock: { totalItems: 35, totalQuantity: 1240, lowStockItems: 4, outOfStockItems: 1 },
  assignments: { openAssignments: 251, assignmentsCreated: 640, assignmentsReturned: 389, totalActivity: 1029 },
  maintenance: {
    total: 57,
    byStatus: [
      { status: 'REPORTED', count: 3 },
      { status: 'IN_PROGRESS', count: 6 },
      { status: 'RESOLVED', count: 45 },
      { status: 'CANCELLED', count: 3 },
    ],
    totalRepairCost: '12890.00',
    recordsWithCost: 21,
    avgResolutionHours: 84,
    workload: {
      totalOpen: 9,
      reportedCount: 3,
      inProgressCount: 6,
      byTechnician: [
        { technician: null, openCount: 2 },
        { technician: 'Kwame Ofori', openCount: 7 },
      ],
    },
  },
  purchases: {
    byStatus: [
      { status: 'DRAFT', count: 2, totalValue: '1500.00' },
      { status: 'CONFIRMED', count: 3, totalValue: '23000.00' },
      { status: 'RECEIVED', count: 18, totalValue: '190000.00' },
      { status: 'CANCELLED', count: 1, totalValue: '0.00' },
    ],
    outstanding: { purchaseCount: 3, outstandingLineCount: 5, outstandingQuantity: 42 },
  },
}

/** A new installation: every count zero, every status present (as the backend fills them). */
export const EMPTY_DASHBOARD_METRICS: DashboardMetrics = {
  ...DASHBOARD_METRICS,
  assets: {
    ...DASHBOARD_METRICS.assets,
    total: 0,
    byStatus: DASHBOARD_METRICS.assets.byStatus.map((entry) => ({ ...entry, count: 0 })),
    byCondition: DASHBOARD_METRICS.assets.byCondition.map((entry) => ({ ...entry, count: 0 })),
    byCategory: [],
    byDepartment: [],
    expiringWarranties: { windowDays: 30, count: 0 },
    value: { ...DASHBOARD_METRICS.assets.value, totalValue: '0.00', coveredAssets: 0, totalAssets: 0, uncoveredAssets: 0 },
  },
  assignments: { openAssignments: 0, assignmentsCreated: 0, assignmentsReturned: 0, totalActivity: 0 },
}
