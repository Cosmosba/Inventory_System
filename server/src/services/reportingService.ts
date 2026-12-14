/**
 * Reporting Service — Stage 5.8.1
 *
 * Asset inventory reporting: summary, groupings, expiring warranties,
 * and partial value summary.
 *
 * Query strategy:
 *   - Status and condition breakdowns use prisma.asset.groupBy — single
 *     aggregation query per dimension.
 *   - Category, department and location groupings use groupBy to get counts,
 *     then a single findMany to fetch names — two queries, no N+1.
 *   - Expiring warranties use a direct findMany with a date-range WHERE clause
 *     executed at the database level.
 *   - Value summary uses prisma.asset.aggregate for the SUM and a count query
 *     for coverage — two queries total.
 *
 * All status and condition values are enumerated explicitly so that zero-count
 * entries are included in summary responses even when no matching rows exist.
 */

import prisma from "../config/database.js";
import {
  buildPaginationResult,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from "../utils/pagination.js";
import type { PaginationResult } from "../utils/pagination.js";
import type { Decimal } from "../../generated/prisma/internal/prismaNamespace.js";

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

// ---------------------------------------------------------------------------
// Return types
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
// A. Asset summary
// ---------------------------------------------------------------------------

/**
 * Returns total asset count, counts by status, and counts by condition.
 * Zero-count statuses and conditions are always included.
 */
export async function getAssetSummary(): Promise<AssetSummary> {
  const [total, statusGroups, conditionGroups] = await Promise.all([
    prisma.asset.count(),
    prisma.asset.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    prisma.asset.groupBy({
      by: ["condition"],
      _count: { id: true },
    }),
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

/**
 * Returns asset count per category, including only categories that have
 * at least one asset. Category names are resolved in a single follow-up query.
 */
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

/**
 * Returns current asset count per department.
 * Assets with no current department are grouped under
 * { departmentId: null, departmentName: null }.
 */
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

/**
 * Returns current asset count per location.
 * Assets with no current location are grouped under
 * { locationId: null, locationName: null }.
 */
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

/**
 * Returns paginated assets whose warrantyExpiryDate falls within [today, today + days].
 *
 * Boundary behaviour:
 *   - "today" is the start of the current UTC day (00:00:00 UTC).
 *   - The upper bound is the end of the day `days` from today (exclusive lt on
 *     the day after the last included day), so an asset expiring exactly on
 *     the last day IS included.
 *   - Assets with warrantyExpiryDate < today (already expired) are excluded.
 *   - Assets with null warrantyExpiryDate are excluded.
 *
 * Results are ordered by warrantyExpiryDate ascending (soonest first).
 */
export async function getAssetsWithExpiringWarranties(
  input: GetExpiringWarrantiesInput
): Promise<PaginationResult<ExpiringWarrantyAsset>> {
  const days = input.days ?? 30;
  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(
    PAGE_SIZE_MAX,
    Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT)
  );

  // Build date window at the database level
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const upperBound = new Date(todayUtc);
  upperBound.setUTCDate(upperBound.getUTCDate() + days + 1); // exclusive upper bound

  const where = {
    warrantyExpiryDate: {
      gte: todayUtc,
      lt: upperBound,
    },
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

/**
 * Returns a partial asset value summary.
 *
 * IMPORTANT: Asset.purchaseCost is nullable. The totalValue reported here
 * covers only assets where purchaseCost IS NOT NULL. It must not be
 * presented as the total value of the entire inventory.
 */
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
    note:
      "totalValue reflects only assets with a recorded purchaseCost and does not represent the full inventory value.",
  };
}
