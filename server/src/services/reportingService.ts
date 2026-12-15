/**
 * Reporting Service — Stage 5.8.1 + 5.8.2 + 5.8.3 + 5.8.4 + 5.8.5
 *
 * Asset inventory reporting (5.8.1):
 *   summary, groupings, expiring warranties, partial value summary.
 *
 * Stock and purchase reporting (5.8.2):
 *   stock summary, movement summary, purchase summary,
 *   outstanding purchases, vendor purchase activity.
 *
 * Assignment and maintenance reporting (5.8.3):
 *   assignment summary, maintenance summary, maintenance workload.
 *
 * Asset lifecycle reporting (5.8.4):
 *   per-asset chronological event timeline.
 *
 * Dashboard metrics (5.8.5):
 *   consolidated dashboard-ready response composed from the above
 *   using parallel aggregations.
 *
 * Query strategy:
 *   - Enum breakdowns use prisma.*.groupBy — single aggregation query per dimension.
 *   - Groupings needing names use groupBy for counts + findMany for names (two queries, no N+1).
 *   - Date filters are applied at the database level via WHERE clauses.
 *   - Financial Decimal values are serialised with .toFixed(2) — never converted to float.
 *   - All status/type enumerations are filled with zero-count entries so every
 *     possible value is always present in the response.
 */

import prisma from "../config/database.js";
import {
  buildPaginationResult,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from "../utils/pagination.js";
import type { PaginationResult } from "../utils/pagination.js";
import type { Decimal } from "../../generated/prisma/internal/prismaNamespace.js";
import { formatEmployeeLabel } from "../utils/employeeLabel.js";

// ---------------------------------------------------------------------------
// Canonical enum value lists — used to fill zero-count entries
// ---------------------------------------------------------------------------

const ALL_ASSET_STATUSES = [
  "AVAILABLE",
  "ASSIGNED",
  "UNDER_MAINTENANCE",
  "RETIRED",
  "DISPOSED",
] as const;

const ALL_ASSET_CONDITIONS = [
  "NEW",
  "GOOD",
  "FAIR",
  "POOR",
  "DAMAGED",
] as const;

const ALL_MOVEMENT_TYPES = [
  "PURCHASE",
  "ISSUE",
  "RETURN",
  "ADJUSTMENT",
  "DISPOSAL",
] as const;

const ALL_PURCHASE_STATUSES = [
  "DRAFT",
  "CONFIRMED",
  "RECEIVED",
  "CANCELLED",
] as const;

const ALL_MAINTENANCE_STATUSES = [
  "REPORTED",
  "IN_PROGRESS",
  "RESOLVED",
  "CANCELLED",
] as const;

// ---------------------------------------------------------------------------
// Return types — Assets (5.8.1)
// ---------------------------------------------------------------------------

export interface AssetStatusCount {
  status: string;
  count: number;
}

export interface AssetConditionCount {
  condition: string;
  count: number;
}

export interface AssetSummary {
  total: number;
  byStatus: AssetStatusCount[];
  byCondition: AssetConditionCount[];
}

export interface AssetsByCategoryItem {
  categoryId: string;
  categoryName: string;
  count: number;
}

export interface AssetsByDepartmentItem {
  departmentId: string | null;
  departmentName: string | null;
  count: number;
}

export interface AssetsByLocationItem {
  locationId: string | null;
  locationName: string | null;
  count: number;
}

export interface ExpiringWarrantyAsset {
  id: string;
  assetTag: string;
  name: string;
  warrantyExpiryDate: Date;
  status: string;
  condition: string;
  categoryId: string;
  categoryName: string;
  currentLocationId: string | null;
  currentLocationName: string | null;
}

export interface AssetValueSummary {
  /** Sum of purchaseCost for assets where purchaseCost IS NOT NULL. */
  totalValue: string;
  /** Number of assets with a recorded purchaseCost. */
  coveredAssets: number;
  /** Total number of registered assets (all statuses). */
  totalAssets: number;
  /** Number of assets without a recorded purchaseCost. */
  uncoveredAssets: number;
  /** Explicit note that this value is partial coverage only. */
  note: string;
}

// ---------------------------------------------------------------------------
// Return types — Stock (5.8.2)
// ---------------------------------------------------------------------------

export interface StockSummary {
  totalItems: number;
  totalQuantity: number;
  /**
   * Items where currentQuantity <= minimumQuantity AND minimumQuantity > 0.
   * Overlaps with outOfStockItems when currentQuantity=0 and minimumQuantity>0.
   */
  lowStockItems: number;
  outOfStockItems: number;
}

export interface MovementTypeCount {
  movementType: string;
  totalQuantity: number;
}

export interface StockMovementSummary {
  byType: MovementTypeCount[];
}

// ---------------------------------------------------------------------------
// Return types — Purchases (5.8.2)
// ---------------------------------------------------------------------------

export interface PurchaseStatusSummaryItem {
  status: string;
  count: number;
  totalValue: string;
}

export interface PurchaseSummary {
  byStatus: PurchaseStatusSummaryItem[];
}

export interface OutstandingPurchaseItem {
  purchaseItemId: string;
  description: string;
  quantity: number;
  quantityReceived: number;
  quantityOutstanding: number;
}

export interface OutstandingPurchase {
  purchaseId: string;
  referenceNumber: string;
  vendorId: string;
  vendorName: string;
  purchaseDate: Date;
  outstandingItems: OutstandingPurchaseItem[];
}

export interface VendorPurchaseActivityItem {
  vendorId: string;
  vendorName: string;
  purchaseCount: number;
  totalValue: string;
}

// ---------------------------------------------------------------------------
// Return types — Assignments (5.8.3)
// ---------------------------------------------------------------------------

export interface AssignmentSummary {
  /**
   * Assignments where returnedAt IS NULL — always all-time, unaffected by date filter.
   */
  openAssignments: number;
  /**
   * Assignments created (assignedAt) within the date window, or all-time if no filter.
   */
  assignmentsCreated: number;
  /**
   * Assignments returned (returnedAt) within the date window, or all-time if no filter.
   */
  assignmentsReturned: number;
  /** assignmentsCreated + assignmentsReturned for the period. */
  totalActivity: number;
}

// ---------------------------------------------------------------------------
// Return types — Maintenance (5.8.3)
// ---------------------------------------------------------------------------

export interface MaintenanceStatusCount {
  status: string;
  count: number;
}

export interface MaintenanceSummary {
  total: number;
  byStatus: MaintenanceStatusCount[];
  totalRepairCost: string;
  recordsWithCost: number;
  /**
   * Average resolution time in hours for RESOLVED records with both
   * reportedDate and resolvedDate. Null when no qualifying records exist.
   */
  avgResolutionHours: number | null;
}

export interface TechnicianWorkloadItem {
  technician: string | null;
  openCount: number;
}

export interface MaintenanceWorkload {
  totalOpen: number;
  reportedCount: number;
  inProgressCount: number;
  byTechnician: TechnicianWorkloadItem[];
}

// ---------------------------------------------------------------------------
// Shared date-filter helpers
// ---------------------------------------------------------------------------

export interface DateRangeInput {
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;   // YYYY-MM-DD
}

export interface GetAssignmentSummaryInput extends DateRangeInput {}
export interface GetMaintenanceSummaryInput extends DateRangeInput {}
export interface GetStockMovementSummaryInput extends DateRangeInput {}
export interface GetPurchaseSummaryInput extends DateRangeInput {}
export interface GetVendorPurchaseActivityInput extends DateRangeInput {}

/**
 * Converts optional YYYY-MM-DD strings into a Prisma-compatible date filter.
 *
 * Boundary convention:
 *   dateFrom — inclusive (>= start of that UTC day)
 *   dateTo   — inclusive (< start of the day AFTER dateTo)
 */
function buildDateFilter(
  dateFrom?: string,
  dateTo?: string
): { gte?: Date; lt?: Date } | undefined {
  if (!dateFrom && !dateTo) return undefined;
  const filter: { gte?: Date; lt?: Date } = {};
  if (dateFrom) filter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  if (dateTo) {
    const upper = new Date(`${dateTo}T00:00:00.000Z`);
    upper.setUTCDate(upper.getUTCDate() + 1);
    filter.lt = upper;
  }
  return filter;
}

// ---------------------------------------------------------------------------
// A. Asset summary
// ---------------------------------------------------------------------------

export async function getAssetSummary(): Promise<AssetSummary> {
  const [total, statusGroups, conditionGroups] = await Promise.all([
    prisma.asset.count(),
    prisma.asset.groupBy({ by: ["status"], _count: { id: true } }),
    prisma.asset.groupBy({ by: ["condition"], _count: { id: true } }),
  ]);

  const statusMap = new Map<string, number>();
  for (const g of statusGroups) statusMap.set(g.status, g._count.id);

  const conditionMap = new Map<string, number>();
  for (const g of conditionGroups) conditionMap.set(g.condition, g._count.id);

  return {
    total,
    byStatus: ALL_ASSET_STATUSES.map((s) => ({
      status: s,
      count: statusMap.get(s) ?? 0,
    })),
    byCondition: ALL_ASSET_CONDITIONS.map((c) => ({
      condition: c,
      count: conditionMap.get(c) ?? 0,
    })),
  };
}

// ---------------------------------------------------------------------------
// B. Assets by category
// ---------------------------------------------------------------------------

export async function getAssetsByCategory(): Promise<AssetsByCategoryItem[]> {
  const groups = await prisma.asset.groupBy({
    by: ["categoryId"],
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });

  if (groups.length === 0) return [];

  const categoryIds = groups.map((g) => g.categoryId);
  const categories = await prisma.assetCategory.findMany({
    where: { id: { in: categoryIds } },
    select: { id: true, name: true },
  });

  const nameMap = new Map(categories.map((c) => [c.id, c.name]));

  return groups.map((g) => ({
    categoryId: g.categoryId,
    categoryName: nameMap.get(g.categoryId) ?? g.categoryId,
    count: g._count.id,
  }));
}

// ---------------------------------------------------------------------------
// C. Assets by department
// ---------------------------------------------------------------------------

export async function getAssetsByDepartment(): Promise<AssetsByDepartmentItem[]> {
  const groups = await prisma.asset.groupBy({
    by: ["currentDepartmentId"],
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });

  if (groups.length === 0) return [];

  const deptIds = groups
    .map((g) => g.currentDepartmentId)
    .filter((id): id is string => id !== null);

  const departments =
    deptIds.length > 0
      ? await prisma.department.findMany({
          where: { id: { in: deptIds } },
          select: { id: true, name: true },
        })
      : [];

  const nameMap = new Map(departments.map((d) => [d.id, d.name]));

  return groups.map((g) => ({
    departmentId: g.currentDepartmentId,
    departmentName:
      g.currentDepartmentId !== null
        ? (nameMap.get(g.currentDepartmentId) ?? g.currentDepartmentId)
        : null,
    count: g._count.id,
  }));
}

// ---------------------------------------------------------------------------
// D. Assets by location
// ---------------------------------------------------------------------------

export async function getAssetsByLocation(): Promise<AssetsByLocationItem[]> {
  const groups = await prisma.asset.groupBy({
    by: ["currentLocationId"],
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });

  if (groups.length === 0) return [];

  const locIds = groups
    .map((g) => g.currentLocationId)
    .filter((id): id is string => id !== null);

  const locations =
    locIds.length > 0
      ? await prisma.location.findMany({
          where: { id: { in: locIds } },
          select: { id: true, name: true },
        })
      : [];

  const nameMap = new Map(locations.map((l) => [l.id, l.name]));

  return groups.map((g) => ({
    locationId: g.currentLocationId,
    locationName:
      g.currentLocationId !== null
        ? (nameMap.get(g.currentLocationId) ?? g.currentLocationId)
        : null,
    count: g._count.id,
  }));
}

// ---------------------------------------------------------------------------
// E. Assets with expiring warranties
// ---------------------------------------------------------------------------

export interface GetExpiringWarrantiesInput {
  days?: number;
  page?: number;
  pageSize?: number;
}

export async function getAssetsWithExpiringWarranties(
  input: GetExpiringWarrantiesInput
): Promise<PaginationResult<ExpiringWarrantyAsset>> {
  const days = input.days ?? 30;
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT)
  );

  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const upperBound = new Date(todayUtc);
  upperBound.setUTCDate(upperBound.getUTCDate() + days + 1);

  const where = {
    warrantyExpiryDate: { gte: todayUtc, lt: upperBound },
  };

  const [rows, total] = await prisma.$transaction([
    prisma.asset.findMany({
      where,
      orderBy: { warrantyExpiryDate: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        assetTag: true,
        name: true,
        warrantyExpiryDate: true,
        status: true,
        condition: true,
        categoryId: true,
        category: { select: { name: true } },
        currentLocationId: true,
        currentLocation: { select: { name: true } },
      },
    }),
    prisma.asset.count({ where }),
  ]);

  const items: ExpiringWarrantyAsset[] = rows.map((r) => ({
    id: r.id,
    assetTag: r.assetTag,
    name: r.name,
    warrantyExpiryDate: r.warrantyExpiryDate!,
    status: r.status,
    condition: r.condition,
    categoryId: r.categoryId,
    categoryName: r.category.name,
    currentLocationId: r.currentLocationId,
    currentLocationName: r.currentLocation?.name ?? null,
  }));

  return buildPaginationResult(items, total, page, pageSize);
}

// ---------------------------------------------------------------------------
// F. Asset value summary
// ---------------------------------------------------------------------------

export async function getAssetValueSummary(): Promise<AssetValueSummary> {
  const [aggregate, totalAssets] = await Promise.all([
    prisma.asset.aggregate({
      _sum: { purchaseCost: true },
      _count: { purchaseCost: true },
    }),
    prisma.asset.count(),
  ]);

  const coveredAssets = aggregate._count.purchaseCost;
  const rawSum: Decimal | null = aggregate._sum.purchaseCost;
  const totalValue = rawSum !== null ? rawSum.toFixed(2) : "0.00";

  return {
    totalValue,
    coveredAssets,
    totalAssets,
    uncoveredAssets: totalAssets - coveredAssets,
    note: "totalValue reflects only assets with a recorded purchaseCost and does not represent the full inventory value.",
  };
}

// ---------------------------------------------------------------------------
// G. Stock summary
// ---------------------------------------------------------------------------

export async function getStockSummary(): Promise<StockSummary> {
  const [totalItems, totalQuantityAgg, lowStockItems, outOfStockItems] =
    await Promise.all([
      prisma.stockItem.count(),
      prisma.stockItem.aggregate({ _sum: { currentQuantity: true } }),
      prisma.stockItem.count({
        where: {
          minimumQuantity: { gt: 0 },
          currentQuantity: { lte: prisma.stockItem.fields.minimumQuantity },
        },
      }),
      prisma.stockItem.count({ where: { currentQuantity: 0 } }),
    ]);

  return {
    totalItems,
    totalQuantity: totalQuantityAgg._sum.currentQuantity ?? 0,
    lowStockItems,
    outOfStockItems,
  };
}

// ---------------------------------------------------------------------------
// H. Stock movement summary
// ---------------------------------------------------------------------------

export async function getStockMovementSummary(
  input: GetStockMovementSummaryInput
): Promise<StockMovementSummary> {
  const dateFilter = buildDateFilter(input.dateFrom, input.dateTo);
  const where = dateFilter ? { createdAt: dateFilter } : {};

  const groups = await prisma.stockMovement.groupBy({
    by: ["movementType"],
    where,
    _sum: { quantity: true },
  });

  const sumMap = new Map<string, number>();
  for (const g of groups) sumMap.set(g.movementType, g._sum.quantity ?? 0);

  return {
    byType: ALL_MOVEMENT_TYPES.map((t) => ({
      movementType: t,
      totalQuantity: sumMap.get(t) ?? 0,
    })),
  };
}

// ---------------------------------------------------------------------------
// I. Purchase summary
// ---------------------------------------------------------------------------

export async function getPurchaseSummary(
  input: GetPurchaseSummaryInput
): Promise<PurchaseSummary> {
  const dateFilter = buildDateFilter(input.dateFrom, input.dateTo);
  const where = dateFilter ? { purchaseDate: dateFilter } : {};

  const groups = await prisma.purchase.groupBy({
    by: ["status"],
    where,
    _count: { id: true },
    _sum: { totalAmount: true },
  });

  const countMap = new Map<string, number>();
  const valueMap = new Map<string, string>();
  for (const g of groups) {
    countMap.set(g.status, g._count.id);
    valueMap.set(
      g.status,
      g._sum.totalAmount !== null ? g._sum.totalAmount.toFixed(2) : "0.00"
    );
  }

  return {
    byStatus: ALL_PURCHASE_STATUSES.map((s) => ({
      status: s,
      count: countMap.get(s) ?? 0,
      totalValue: valueMap.get(s) ?? "0.00",
    })),
  };
}

// ---------------------------------------------------------------------------
// J. Outstanding purchases
// ---------------------------------------------------------------------------

export interface GetOutstandingPurchasesInput {
  page?: number;
  pageSize?: number;
}

export async function getOutstandingPurchases(
  input: GetOutstandingPurchasesInput
): Promise<PaginationResult<OutstandingPurchase>> {
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT)
  );

  const where = {
    status: "CONFIRMED" as const,
    purchaseItems: {
      some: {
        quantityReceived: { lt: prisma.purchaseItem.fields.quantity },
      },
    },
  };

  const [rows, total] = await prisma.$transaction([
    prisma.purchase.findMany({
      where,
      orderBy: { purchaseDate: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        referenceNumber: true,
        vendorId: true,
        purchaseDate: true,
        vendor: { select: { name: true } },
        purchaseItems: {
          where: {
            quantityReceived: { lt: prisma.purchaseItem.fields.quantity },
          },
          select: {
            id: true,
            description: true,
            quantity: true,
            quantityReceived: true,
          },
        },
      },
    }),
    prisma.purchase.count({ where }),
  ]);

  const items: OutstandingPurchase[] = rows.map((r) => ({
    purchaseId: r.id,
    referenceNumber: r.referenceNumber,
    vendorId: r.vendorId,
    vendorName: r.vendor.name,
    purchaseDate: r.purchaseDate,
    outstandingItems: r.purchaseItems.map((pi) => ({
      purchaseItemId: pi.id,
      description: pi.description,
      quantity: pi.quantity,
      quantityReceived: pi.quantityReceived,
      quantityOutstanding: pi.quantity - pi.quantityReceived,
    })),
  }));

  return buildPaginationResult(items, total, page, pageSize);
}

// ---------------------------------------------------------------------------
// K. Vendor purchase activity
// ---------------------------------------------------------------------------

export async function getVendorPurchaseActivity(
  input: GetVendorPurchaseActivityInput
): Promise<VendorPurchaseActivityItem[]> {
  const dateFilter = buildDateFilter(input.dateFrom, input.dateTo);
  const where = dateFilter ? { purchaseDate: dateFilter } : {};

  const groups = await prisma.purchase.groupBy({
    by: ["vendorId"],
    where,
    _count: { id: true },
    _sum: { totalAmount: true },
    orderBy: { _sum: { totalAmount: "desc" } },
  });

  if (groups.length === 0) return [];

  const vendorIds = groups.map((g) => g.vendorId);
  const vendors = await prisma.vendor.findMany({
    where: { id: { in: vendorIds } },
    select: { id: true, name: true },
  });

  const nameMap = new Map(vendors.map((v) => [v.id, v.name]));

  return groups.map((g) => ({
    vendorId: g.vendorId,
    vendorName: nameMap.get(g.vendorId) ?? g.vendorId,
    purchaseCount: g._count.id,
    totalValue:
      g._sum.totalAmount !== null ? g._sum.totalAmount.toFixed(2) : "0.00",
  }));
}

// ---------------------------------------------------------------------------
// L. Assignment summary
// ---------------------------------------------------------------------------

/**
 * Returns assignment activity summary.
 *
 * Date filter behaviour:
 *   - openAssignments: always all-time (returnedAt IS NULL, unaffected by window).
 *   - assignmentsCreated: filtered by AssetAssignment.assignedAt (Timestamptz).
 *   - assignmentsReturned: filtered by AssetAssignment.returnedAt (Timestamptz).
 *
 * When no date range is supplied:
 *   - assignmentsCreated = all-time total assignments.
 *   - assignmentsReturned = all-time returned assignments (returnedAt IS NOT NULL).
 */
export async function getAssignmentSummary(
  input: GetAssignmentSummaryInput
): Promise<AssignmentSummary> {
  const dateFilter = buildDateFilter(input.dateFrom, input.dateTo);

  const [openAssignments, assignmentsCreated, assignmentsReturned] =
    await Promise.all([
      prisma.assetAssignment.count({ where: { returnedAt: null } }),
      prisma.assetAssignment.count(
        dateFilter ? { where: { assignedAt: dateFilter } } : undefined
      ),
      dateFilter
        ? prisma.assetAssignment.count({ where: { returnedAt: dateFilter } })
        : prisma.assetAssignment.count({ where: { NOT: { returnedAt: null } } }),
    ]);

  return {
    openAssignments,
    assignmentsCreated,
    assignmentsReturned,
    totalActivity: assignmentsCreated + assignmentsReturned,
  };
}

// ---------------------------------------------------------------------------
// M. Maintenance summary
// ---------------------------------------------------------------------------

/**
 * Returns maintenance record summary.
 *
 * Date filter applies to MaintenanceRecord.reportedDate (Date field) —
 * the primary event date, always present on every record.
 *
 * avgResolutionHours:
 *   - Only RESOLVED records with both reportedDate and resolvedDate are used.
 *   - resolvedDate is a Date column (no time component); resolution time is
 *     measured in whole days converted to hours.
 *   - Null when no qualifying records exist in the filtered set.
 */
export async function getMaintenanceSummary(
  input: GetMaintenanceSummaryInput
): Promise<MaintenanceSummary> {
  const dateFilter = buildDateFilter(input.dateFrom, input.dateTo);
  const baseWhere = dateFilter ? { reportedDate: dateFilter } : {};

  const [total, statusGroups, costAggregate, resolvedRecords] =
    await Promise.all([
      prisma.maintenanceRecord.count({ where: baseWhere }),
      prisma.maintenanceRecord.groupBy({
        by: ["status"],
        where: baseWhere,
        _count: { _all: true },
      }),
      prisma.maintenanceRecord.aggregate({
        where: { ...baseWhere, repairCost: { not: null } },
        _sum: { repairCost: true },
        _count: { repairCost: true },
      }),
      prisma.maintenanceRecord.findMany({
        where: {
          ...baseWhere,
          status: "RESOLVED",
          resolvedDate: { not: null },
        },
        select: { reportedDate: true, resolvedDate: true },
      }),
    ]);

  const statusMap = new Map<string, number>();
  for (const g of statusGroups) statusMap.set(g.status, g._count._all);

  const rawCostSum: Decimal | null = costAggregate._sum.repairCost;
  const totalRepairCost = rawCostSum !== null ? rawCostSum.toFixed(2) : "0.00";
  const recordsWithCost = costAggregate._count.repairCost;

  let avgResolutionHours: number | null = null;
  if (resolvedRecords.length > 0) {
    const totalHours = resolvedRecords.reduce((sum, r) => {
      const diffMs =
        new Date(r.resolvedDate!).getTime() -
        new Date(r.reportedDate).getTime();
      return sum + diffMs / (1000 * 60 * 60);
    }, 0);
    avgResolutionHours =
      Math.round((totalHours / resolvedRecords.length) * 100) / 100;
  }

  return {
    total,
    byStatus: ALL_MAINTENANCE_STATUSES.map((s) => ({
      status: s,
      count: statusMap.get(s) ?? 0,
    })),
    totalRepairCost,
    recordsWithCost,
    avgResolutionHours,
  };
}

// ---------------------------------------------------------------------------
// N. Maintenance workload
// ---------------------------------------------------------------------------

/**
 * Returns current maintenance workload.
 *
 * "Open" = status IN (REPORTED, IN_PROGRESS).
 * RESOLVED and CANCELLED records are excluded.
 *
 * Technician grouping uses MaintenanceRecord.technician (nullable String).
 * Unassigned records (technician IS NULL) appear as { technician: null }.
 *
 * No date filter — workload always reflects current state.
 */
export async function getMaintenanceWorkload(): Promise<MaintenanceWorkload> {
  const openStatuses = ["REPORTED", "IN_PROGRESS"] as const;

  const [reportedCount, inProgressCount, techGroups] = await Promise.all([
    prisma.maintenanceRecord.count({ where: { status: "REPORTED" } }),
    prisma.maintenanceRecord.count({ where: { status: "IN_PROGRESS" } }),
    prisma.maintenanceRecord.groupBy({
      by: ["technician"],
      where: { status: { in: [...openStatuses] } },
      _count: { _all: true },
    }),
  ]);

  const byTechnician: TechnicianWorkloadItem[] = techGroups.map((g) => ({
    technician: g.technician,
    openCount: g._count._all,
  }));

  return {
    totalOpen: reportedCount + inProgressCount,
    reportedCount,
    inProgressCount,
    byTechnician,
  };
}

// ---------------------------------------------------------------------------
// O. Asset lifecycle
// ---------------------------------------------------------------------------

/**
 * Lifecycle event types.
 *
 * ASSET_REGISTERED   — Asset.createdAt (always present).
 * ASSET_PURCHASED    — Asset.purchaseDate when set (purchase date recorded on the asset).
 * ASSET_RECEIVED     — PurchaseReceipt.receivedAt when Asset.receiptItemId is set.
 * ASSIGNED           — AssetAssignment.assignedAt.
 * RETURNED           — AssetAssignment.returnedAt (non-null assignments only).
 * MAINTENANCE_REPORTED  — MaintenanceRecord.reportedDate.
 * MAINTENANCE_STARTED   — MaintenanceRecord.startedDate (when set).
 * MAINTENANCE_RESOLVED  — MaintenanceRecord.resolvedDate for RESOLVED records.
 * MAINTENANCE_CANCELLED — MaintenanceRecord.resolvedDate for CANCELLED records
 *                         (resolvedDate is nullable; event only emitted when set).
 * AUDIT_EVENT        — AuditLog entries where entityType='asset' and entityId=assetId.
 *
 * Unavailable event types (not fabricated):
 *   - RETIRED / DISPOSED: Asset.status is current-only; no status-change history table exists.
 *     AuditLog may capture these if the application writes audit entries, but that is
 *     surfaced as AUDIT_EVENT rather than a typed status-change event.
 */
export type LifecycleEventType =
  | "ASSET_REGISTERED"
  | "ASSET_PURCHASED"
  | "ASSET_RECEIVED"
  | "ASSIGNED"
  | "RETURNED"
  | "MAINTENANCE_REPORTED"
  | "MAINTENANCE_STARTED"
  | "MAINTENANCE_RESOLVED"
  | "MAINTENANCE_CANCELLED"
  | "AUDIT_EVENT";

export interface LifecycleEvent {
  eventType: LifecycleEventType;
  /** ISO-8601 string. Timestamptz for assignment/receipt/audit events; Date-only for maintenance/purchase dates. */
  eventDate: string;
  description: string;
  sourceId: string;
  sourceType: string;
  /** Username of the acting user, where available. */
  actor: string | null;
  metadata: Record<string, string | number | boolean | null>;
}

export interface AssetLifecycleAsset {
  id: string;
  assetTag: string;
  name: string;
  status: string;
  condition: string;
  categoryId: string;
  categoryName: string;
}

export interface AssetLifecycleResult {
  asset: AssetLifecycleAsset;
  events: LifecycleEvent[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface GetAssetLifecycleInput {
  assetId: string;
  page?: number;
  pageSize?: number;
}

/**
 * Returns a paginated chronological lifecycle timeline for a single asset.
 *
 * Event sources (all filtered to the specific assetId):
 *   1. Asset registration (Asset.createdAt)
 *   2. Asset purchase date (Asset.purchaseDate, if set)
 *   3. Receipt event (PurchaseReceipt via Asset.receiptItemId, if set)
 *   4. Assignments (AssetAssignment.assignedAt)
 *   5. Returns (AssetAssignment.returnedAt, non-null only)
 *   6. Maintenance reported (MaintenanceRecord.reportedDate)
 *   7. Maintenance started (MaintenanceRecord.startedDate, if set)
 *   8. Maintenance resolved/cancelled (MaintenanceRecord.resolvedDate, if set)
 *   9. Audit log entries (AuditLog where entityType='asset' and entityId=assetId)
 *
 * Ordering: eventDate ascending, then sourceType ascending, then sourceId ascending
 * for deterministic secondary ordering when timestamps match.
 *
 * Returns null when the asset does not exist.
 */
export async function getAssetLifecycle(
  input: GetAssetLifecycleInput
): Promise<AssetLifecycleResult | null> {
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT)
  );

  // Fetch asset + related data in parallel
  const [asset, assignments, maintenanceRecords, auditLogs] = await Promise.all([
    prisma.asset.findUnique({
      where: { id: input.assetId },
      select: {
        id: true,
        assetTag: true,
        name: true,
        status: true,
        condition: true,
        categoryId: true,
        category: { select: { name: true } },
        purchaseDate: true,
        purchaseCost: true,
        createdAt: true,
        receiptItemId: true,
        receiptItem: {
          select: {
            id: true,
            receipt: {
              select: {
                id: true,
                receivedAt: true,
                receivedBy: { select: { username: true } },
                purchase: {
                  select: {
                    id: true,
                    referenceNumber: true,
                    vendor: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.assetAssignment.findMany({
      where: { assetId: input.assetId },
      select: {
        id: true,
        assignedAt: true,
        returnedAt: true,
        notes: true,
        returnNotes: true,
        returnCondition: true,
        employee: { select: { firstName: true, lastName: true, employeeNumber: true } },
        department: { select: { name: true } },
        location: { select: { name: true } },
        assignedBy: { select: { username: true } },
        returnedBy: { select: { username: true } },
      },
      orderBy: { assignedAt: "asc" },
    }),
    prisma.maintenanceRecord.findMany({
      where: { assetId: input.assetId },
      select: {
        id: true,
        status: true,
        reportedDate: true,
        startedDate: true,
        resolvedDate: true,
        problemDescription: true,
        repairDescription: true,
        repairCost: true,
        technician: true,
        createdBy: { select: { username: true } },
        assignedTo: { select: { username: true } },
      },
      orderBy: { reportedDate: "asc" },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "asset", entityId: input.assetId },
      select: {
        id: true,
        action: true,
        createdAt: true,
        user: { select: { username: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  if (!asset) return null;

  const events: LifecycleEvent[] = [];

  // 1. Asset registration
  events.push({
    eventType: "ASSET_REGISTERED",
    eventDate: asset.createdAt.toISOString(),
    description: `Asset ${asset.assetTag} registered`,
    sourceId: asset.id,
    sourceType: "asset",
    actor: null,
    metadata: {
      assetTag: asset.assetTag,
      name: asset.name,
      categoryName: asset.category.name,
    },
  });

  // 2. Asset purchase date (if recorded on the asset itself)
  if (asset.purchaseDate) {
    events.push({
      eventType: "ASSET_PURCHASED",
      eventDate: (asset.purchaseDate as Date).toISOString().slice(0, 10),
      description: `Asset ${asset.assetTag} purchase date recorded`,
      sourceId: asset.id,
      sourceType: "asset",
      actor: null,
      metadata: {
        purchaseDate: (asset.purchaseDate as Date).toISOString().slice(0, 10),
        purchaseCost:
          asset.purchaseCost !== null
            ? (asset.purchaseCost as import("../../generated/prisma/internal/prismaNamespace.js").Decimal).toFixed(2)
            : null,
      },
    });
  }

  // 3. Receipt event (via receiptItemId → PurchaseReceipt)
  if (asset.receiptItem) {
    const receipt = asset.receiptItem.receipt;
    events.push({
      eventType: "ASSET_RECEIVED",
      eventDate: receipt.receivedAt.toISOString(),
      description: `Asset ${asset.assetTag} received via purchase ${receipt.purchase.referenceNumber}`,
      sourceId: receipt.id,
      sourceType: "purchase_receipt",
      actor: receipt.receivedBy?.username ?? null,
      metadata: {
        purchaseId: receipt.purchase.id,
        referenceNumber: receipt.purchase.referenceNumber,
        vendorName: receipt.purchase.vendor.name,
      },
    });
  }

  // 4 & 5. Assignments and returns
  for (const a of assignments) {
    const empName = `${a.employee.firstName} ${a.employee.lastName}`;
    events.push({
      eventType: "ASSIGNED",
      eventDate: a.assignedAt.toISOString(),
      description: `Asset assigned to ${formatEmployeeLabel(a.employee.firstName, a.employee.lastName, a.employee.employeeNumber)}`,
      sourceId: a.id,
      sourceType: "asset_assignment",
      actor: a.assignedBy?.username ?? null,
      metadata: {
        employeeNumber: a.employee.employeeNumber,
        employeeName: empName,
        departmentName: a.department?.name ?? null,
        locationName: a.location?.name ?? null,
        notes: a.notes ?? null,
      },
    });

    if (a.returnedAt !== null) {
      events.push({
        eventType: "RETURNED",
        eventDate: a.returnedAt.toISOString(),
        description: `Asset returned from ${formatEmployeeLabel(a.employee.firstName, a.employee.lastName, a.employee.employeeNumber)}`,
        sourceId: a.id,
        sourceType: "asset_assignment",
        actor: a.returnedBy?.username ?? null,
        metadata: {
          employeeNumber: a.employee.employeeNumber,
          employeeName: empName,
          returnCondition: a.returnCondition ?? null,
          returnNotes: a.returnNotes ?? null,
        },
      });
    }
  }

  // 6, 7, 8. Maintenance events
  for (const m of maintenanceRecords) {
    // Reported
    events.push({
      eventType: "MAINTENANCE_REPORTED",
      eventDate: (m.reportedDate as Date).toISOString().slice(0, 10),
      description: `Maintenance reported: ${m.problemDescription.slice(0, 100)}`,
      sourceId: m.id,
      sourceType: "maintenance_record",
      actor: m.createdBy?.username ?? null,
      metadata: {
        status: m.status,
        technician: m.technician ?? null,
        assignedTo: m.assignedTo?.username ?? null,
      },
    });

    // Started
    if (m.startedDate) {
      events.push({
        eventType: "MAINTENANCE_STARTED",
        eventDate: (m.startedDate as Date).toISOString().slice(0, 10),
        description: `Maintenance started`,
        sourceId: m.id,
        sourceType: "maintenance_record",
        actor: m.assignedTo?.username ?? null,
        metadata: {
          technician: m.technician ?? null,
        },
      });
    }

    // Resolved or cancelled (only when resolvedDate is set)
    if (m.resolvedDate) {
      const isResolved = m.status === "RESOLVED";
      events.push({
        eventType: isResolved ? "MAINTENANCE_RESOLVED" : "MAINTENANCE_CANCELLED",
        eventDate: (m.resolvedDate as Date).toISOString().slice(0, 10),
        description: isResolved
          ? `Maintenance resolved${m.repairDescription ? `: ${m.repairDescription.slice(0, 100)}` : ""}`
          : `Maintenance cancelled`,
        sourceId: m.id,
        sourceType: "maintenance_record",
        actor: m.assignedTo?.username ?? null,
        metadata: {
          repairCost:
            m.repairCost !== null
              ? (m.repairCost as import("../../generated/prisma/internal/prismaNamespace.js").Decimal).toFixed(2)
              : null,
          technician: m.technician ?? null,
        },
      });
    }
  }

  // 9. Audit log events
  for (const log of auditLogs) {
    events.push({
      eventType: "AUDIT_EVENT",
      eventDate: log.createdAt.toISOString(),
      description: `Audit: ${log.action}`,
      sourceId: log.id,
      sourceType: "audit_log",
      actor: log.user?.username ?? null,
      metadata: {
        action: log.action,
      },
    });
  }

  // Sort: eventDate asc, then sourceType asc, then sourceId asc
  events.sort((a, b) => {
    const dateCmp = a.eventDate.localeCompare(b.eventDate);
    if (dateCmp !== 0) return dateCmp;
    const typeCmp = a.sourceType.localeCompare(b.sourceType);
    if (typeCmp !== 0) return typeCmp;
    return a.sourceId.localeCompare(b.sourceId);
  });

  const total = events.length;
  const paginatedEvents = events.slice((page - 1) * pageSize, page * pageSize);

  return {
    asset: {
      id: asset.id,
      assetTag: asset.assetTag,
      name: asset.name,
      status: asset.status,
      condition: asset.condition,
      categoryId: asset.categoryId,
      categoryName: asset.category.name,
    },
    events: paginatedEvents,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// Stage 5.8.5 — Dashboard metrics
// ---------------------------------------------------------------------------

/**
 * Default warranty-expiry window (days) used by the dashboard card.
 * Matches the default used by GET /api/reports/assets/expiring-warranties.
 */
export const DASHBOARD_WARRANTY_WINDOW_DAYS = 30;

export interface DashboardExpiringWarranties {
  windowDays: number;
  count: number;
}

export interface DashboardAssetsOverview {
  total: number;
  byStatus: AssetStatusCount[];
  byCondition: AssetConditionCount[];
  byCategory: AssetsByCategoryItem[];
  byDepartment: AssetsByDepartmentItem[];
  expiringWarranties: DashboardExpiringWarranties;
  value: AssetValueSummary;
}

export interface DashboardStockOverview {
  totalItems: number;
  totalQuantity: number;
  lowStockItems: number;
  outOfStockItems: number;
}

export interface DashboardAssignmentsOverview {
  openAssignments: number;
  assignmentsCreated: number;
  assignmentsReturned: number;
  totalActivity: number;
}

export interface DashboardMaintenanceOverview {
  total: number;
  byStatus: MaintenanceStatusCount[];
  totalRepairCost: string;
  recordsWithCost: number;
  avgResolutionHours: number | null;
  workload: MaintenanceWorkload;
}

export interface DashboardOutstandingPurchases {
  /** Distinct CONFIRMED purchases with at least one outstanding item. */
  purchaseCount: number;
  /** Total outstanding purchase-item rows across those purchases. */
  outstandingLineCount: number;
  /** Sum of (quantity - quantityReceived) across outstanding items. */
  outstandingQuantity: number;
}

export interface DashboardPurchasesOverview {
  byStatus: PurchaseStatusSummaryItem[];
  outstanding: DashboardOutstandingPurchases;
}

export interface DashboardPeriod {
  dateFrom: string | null;
  dateTo: string | null;
}

export interface DashboardMetrics {
  /** ISO-8601 timestamp when this snapshot was assembled. */
  generatedAt: string;
  /** The period applied to date-filtered metrics. Nulls when omitted. */
  period: DashboardPeriod;
  assets: DashboardAssetsOverview;
  stock: DashboardStockOverview;
  assignments: DashboardAssignmentsOverview;
  maintenance: DashboardMaintenanceOverview;
  purchases: DashboardPurchasesOverview;
}

export interface GetDashboardMetricsInput extends DateRangeInput {}

/**
 * Count-only variant of getAssetsWithExpiringWarranties for the dashboard.
 * Applies the same window semantics: today (UTC) inclusive through
 * today + days (UTC) inclusive. Already-expired and null warranty dates
 * are excluded.
 */
async function getExpiringWarrantyCount(days: number): Promise<number> {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const upperBound = new Date(todayUtc);
  upperBound.setUTCDate(upperBound.getUTCDate() + days + 1);

  return prisma.asset.count({
    where: { warrantyExpiryDate: { gte: todayUtc, lt: upperBound } },
  });
}

/**
 * Current-state outstanding-purchases summary — always all-time, never
 * affected by a date filter. Returns compact totals suitable for a
 * dashboard card without paging through purchase rows.
 */
async function getOutstandingPurchasesSummary(): Promise<DashboardOutstandingPurchases> {
  const [lineAggregate, distinctPurchases] = await Promise.all([
    prisma.purchaseItem.aggregate({
      where: {
        purchase: { status: "CONFIRMED" },
        quantityReceived: { lt: prisma.purchaseItem.fields.quantity },
      },
      _count: { _all: true },
      _sum: { quantity: true, quantityReceived: true },
    }),
    prisma.purchase.count({
      where: {
        status: "CONFIRMED",
        purchaseItems: {
          some: {
            quantityReceived: { lt: prisma.purchaseItem.fields.quantity },
          },
        },
      },
    }),
  ]);

  const totalQuantity = lineAggregate._sum.quantity ?? 0;
  const totalReceived = lineAggregate._sum.quantityReceived ?? 0;

  return {
    purchaseCount: distinctPurchases,
    outstandingLineCount: lineAggregate._count._all,
    outstandingQuantity: totalQuantity - totalReceived,
  };
}

/**
 * Builds a consolidated, dashboard-ready snapshot from the existing
 * reporting primitives. All independent aggregations run in parallel.
 *
 * Date-filter semantics (dateFrom/dateTo in YYYY-MM-DD):
 *   - Current-state metrics (asset counts, stock summary, open
 *     assignments, maintenance workload, outstanding purchases,
 *     expiring warranties) are always unaffected by the window.
 *   - Dated-activity metrics (assignments created/returned,
 *     maintenance summary by reportedDate, purchase summary by
 *     purchaseDate) use the window when supplied.
 *
 * Decimal values are serialised as strings; see the primitive services
 * for the exact fields affected.
 */
export async function getDashboardMetrics(
  input: GetDashboardMetricsInput
): Promise<DashboardMetrics> {
  const [
    assetSummary,
    assetsByCategory,
    assetsByDepartment,
    assetValue,
    expiringCount,
    stockSummary,
    assignmentSummary,
    maintenanceSummary,
    maintenanceWorkload,
    purchaseSummary,
    outstandingPurchases,
  ] = await Promise.all([
    getAssetSummary(),
    getAssetsByCategory(),
    getAssetsByDepartment(),
    getAssetValueSummary(),
    getExpiringWarrantyCount(DASHBOARD_WARRANTY_WINDOW_DAYS),
    getStockSummary(),
    getAssignmentSummary({ dateFrom: input.dateFrom, dateTo: input.dateTo }),
    getMaintenanceSummary({ dateFrom: input.dateFrom, dateTo: input.dateTo }),
    getMaintenanceWorkload(),
    getPurchaseSummary({ dateFrom: input.dateFrom, dateTo: input.dateTo }),
    getOutstandingPurchasesSummary(),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    period: {
      dateFrom: input.dateFrom ?? null,
      dateTo: input.dateTo ?? null,
    },
    assets: {
      total: assetSummary.total,
      byStatus: assetSummary.byStatus,
      byCondition: assetSummary.byCondition,
      byCategory: assetsByCategory,
      byDepartment: assetsByDepartment,
      expiringWarranties: {
        windowDays: DASHBOARD_WARRANTY_WINDOW_DAYS,
        count: expiringCount,
      },
      value: assetValue,
    },
    stock: stockSummary,
    assignments: assignmentSummary,
    maintenance: {
      total: maintenanceSummary.total,
      byStatus: maintenanceSummary.byStatus,
      totalRepairCost: maintenanceSummary.totalRepairCost,
      recordsWithCost: maintenanceSummary.recordsWithCost,
      avgResolutionHours: maintenanceSummary.avgResolutionHours,
      workload: maintenanceWorkload,
    },
    purchases: {
      byStatus: purchaseSummary.byStatus,
      outstanding: outstandingPurchases,
    },
  };
}
