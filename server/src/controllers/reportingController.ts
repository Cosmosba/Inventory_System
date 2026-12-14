/**
 * Reporting Controller — Stage 5.8.1 + 5.8.2 + 5.8.3 + 5.8.4 + 5.8.5
 *
 * Handles:
 *   GET /api/reports/assets/summary                  — total, status and condition breakdown
 *   GET /api/reports/assets/by-category              — asset count per category
 *   GET /api/reports/assets/by-department            — asset count per department
 *   GET /api/reports/assets/by-location              — asset count per location
 *   GET /api/reports/assets/expiring-warranties      — paginated expiring warranties
 *   GET /api/reports/assets/value                    — partial asset value summary
 *   GET /api/reports/stock/summary                   — stock item counts and quantities
 *   GET /api/reports/stock/movements                 — movement quantities by type
 *   GET /api/reports/purchases/summary               — purchase counts and values by status
 *   GET /api/reports/purchases/outstanding           — confirmed purchases with open items
 *   GET /api/reports/purchases/by-vendor             — purchase activity grouped by vendor
 *   GET /api/reports/assignments/summary             — open, created, returned, total activity
 *   GET /api/reports/maintenance/summary             — status breakdown, repair cost, avg resolution
 *   GET /api/reports/maintenance/workload            — open counts by status and technician
 *   GET /api/reports/assets/:assetId/lifecycle       — per-asset chronological event timeline
 *   GET /api/reports/dashboard                       — consolidated dashboard metrics
 */

import type { Request, Response } from "express";
import { z } from "zod";
import {
  getAssetSummary,
  getAssetsByCategory,
  getAssetsByDepartment,
  getAssetsByLocation,
  getAssetsWithExpiringWarranties,
  getAssetValueSummary,
  getStockSummary,
  getStockMovementSummary,
  getPurchaseSummary,
  getOutstandingPurchases,
  getVendorPurchaseActivity,
  getAssignmentSummary,
  getMaintenanceSummary,
  getMaintenanceWorkload,
  getAssetLifecycle,
  getDashboardMetrics,
} from "../services/reportingService.js";

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const expiringWarrantiesQuerySchema = z.object({
  days:     z.coerce.number().int().min(1).max(3650).default(30),
  page:     z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/reports/assets/summary
 *
 * Returns total asset count, counts by status and counts by condition.
 * Zero-count statuses and conditions are always present in the response.
 */
export async function getAssetSummaryHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const summary = await getAssetSummary();
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/assets/by-category
 *
 * Returns asset count grouped by category, ordered by count descending.
 * Only categories with at least one asset are included.
 */
export async function getAssetsByCategoryHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const items = await getAssetsByCategory();
  res.status(200).json({ success: true, data: { items } });
}

/**
 * GET /api/reports/assets/by-department
 *
 * Returns current asset count grouped by department, ordered by count descending.
 * Assets with no current department appear as { departmentId: null, departmentName: null }.
 */
export async function getAssetsByDepartmentHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const items = await getAssetsByDepartment();
  res.status(200).json({ success: true, data: { items } });
}

/**
 * GET /api/reports/assets/by-location
 *
 * Returns current asset count grouped by location, ordered by count descending.
 * Assets with no current location appear as { locationId: null, locationName: null }.
 */
export async function getAssetsByLocationHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const items = await getAssetsByLocation();
  res.status(200).json({ success: true, data: { items } });
}

/**
 * GET /api/reports/assets/expiring-warranties
 *
 * Returns paginated assets whose warranty expires within the requested window.
 * Query parameters:
 *   days     — number of days from today (1–3650, default 30)
 *   page     — page number (default 1)
 *   pageSize — items per page (1–100, default 20)
 *
 * Already-expired warranties and null warranty dates are excluded.
 * Results are ordered by warrantyExpiryDate ascending (soonest first).
 */
export async function getExpiringWarrantiesHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = expiringWarrantiesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const result = await getAssetsWithExpiringWarranties(parsed.data);
  res.status(200).json({ success: true, data: result });
}

/**
 * GET /api/reports/assets/value
 *
 * Returns a partial asset value summary.
 * totalValue covers only assets with a recorded purchaseCost.
 * The response includes coveredAssets, totalAssets and uncoveredAssets
 * so callers can understand the coverage fraction.
 */
export async function getAssetValueHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const summary = await getAssetValueSummary();
  res.status(200).json({ success: true, data: { summary } });
}

// ---------------------------------------------------------------------------
// Stage 5.8.2 schemas
// ---------------------------------------------------------------------------

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const dateRangeQuerySchema = z.object({
  dateFrom: z.string().regex(ISO_DATE, "dateFrom must be YYYY-MM-DD").optional(),
  dateTo:   z.string().regex(ISO_DATE, "dateTo must be YYYY-MM-DD").optional(),
});

const paginatedDateRangeQuerySchema = dateRangeQuerySchema.extend({
  page:     z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------------------------------------------------------------------------
// Stage 5.8.2 handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/reports/stock/summary
 *
 * Returns total stock item count, total quantity, low-stock count and
 * out-of-stock count.
 */
export async function getStockSummaryHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const summary = await getStockSummary();
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/stock/movements
 *
 * Returns movement quantities grouped by type.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 */
export async function getStockMovementSummaryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const summary = await getStockMovementSummary(parsed.data);
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/purchases/summary
 *
 * Returns purchase count and total value grouped by status.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 */
export async function getPurchaseSummaryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const summary = await getPurchaseSummary(parsed.data);
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/purchases/outstanding
 *
 * Returns paginated confirmed purchases with outstanding quantities.
 * Query parameters: page, pageSize.
 */
export async function getOutstandingPurchasesHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = paginatedDateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const result = await getOutstandingPurchases(parsed.data);
  res.status(200).json({ success: true, data: result });
}

/**
 * GET /api/reports/purchases/by-vendor
 *
 * Returns purchase activity grouped by vendor.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 */
export async function getVendorPurchaseActivityHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const items = await getVendorPurchaseActivity(parsed.data);
  res.status(200).json({ success: true, data: { items } });
}

// ---------------------------------------------------------------------------
// Stage 5.8.3 handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/reports/assignments/summary
 *
 * Returns open assignment count, assignments created and returned within
 * the optional date window, and total activity.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 */
export async function getAssignmentSummaryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const summary = await getAssignmentSummary(parsed.data);
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/maintenance/summary
 *
 * Returns maintenance status breakdown, repair cost totals and average
 * resolution time.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 */
export async function getMaintenanceSummaryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const summary = await getMaintenanceSummary(parsed.data);
  res.status(200).json({ success: true, data: { summary } });
}

/**
 * GET /api/reports/maintenance/workload
 *
 * Returns current open maintenance counts by status and technician.
 * No date filter — always reflects current state.
 */
export async function getMaintenanceWorkloadHandler(
  _req: Request,
  res: Response
): Promise<void> {
  const workload = await getMaintenanceWorkload();
  res.status(200).json({ success: true, data: { workload } });
}

// ---------------------------------------------------------------------------
// Stage 5.8.4 schemas and handlers
// ---------------------------------------------------------------------------

const lifecycleParamSchema = z.object({
  assetId: z.string().uuid("assetId must be a valid UUID"),
});

const lifecycleQuerySchema = z.object({
  page:     z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * GET /api/reports/assets/:assetId/lifecycle
 *
 * Returns a paginated chronological lifecycle timeline for a single asset.
 * Events are ordered oldest-first with deterministic secondary ordering.
 *
 * Path parameters:
 *   assetId — UUID of the asset
 *
 * Query parameters:
 *   page     — page number (default 1)
 *   pageSize — items per page (1–100, default 20)
 *
 * Returns 404 when the asset does not exist.
 */
export async function getAssetLifecycleHandler(
  req: Request,
  res: Response
): Promise<void> {
  const paramsParsed = lifecycleParamSchema.safeParse(req.params);
  if (!paramsParsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: paramsParsed.error.flatten().fieldErrors,
    });
    return;
  }

  const queryParsed = lifecycleQuerySchema.safeParse(req.query);
  if (!queryParsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: queryParsed.error.flatten().fieldErrors,
    });
    return;
  }

  const result = await getAssetLifecycle({
    assetId: paramsParsed.data.assetId,
    page: queryParsed.data.page,
    pageSize: queryParsed.data.pageSize,
  });

  if (result === null) {
    res.status(404).json({ success: false, message: "Asset not found." });
    return;
  }

  res.status(200).json({ success: true, data: result });
}

// ---------------------------------------------------------------------------
// Stage 5.8.5 — Dashboard metrics
// ---------------------------------------------------------------------------

/**
 * GET /api/reports/dashboard
 *
 * Returns a consolidated, dashboard-ready snapshot.
 * Optional query parameters: dateFrom, dateTo (YYYY-MM-DD).
 *
 * Current-state metrics (assets totals and groupings, stock summary,
 * open assignments, maintenance workload, outstanding purchases,
 * expiring warranties) are unaffected by the date window.
 *
 * Dated-activity metrics (assignments created/returned, maintenance
 * summary by reportedDate, purchase summary by purchaseDate) use the
 * window when supplied.
 */
export async function getDashboardHandler(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = dateRangeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: parsed.error.flatten().fieldErrors,
    });
    return;
  }
  const dashboard = await getDashboardMetrics(parsed.data);
  res.status(200).json({ success: true, data: dashboard });
}
