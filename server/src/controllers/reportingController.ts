/**
 * Reporting Controller — Stage 5.8.1
 *
 * Handles:
 *   GET /api/reports/assets/summary            — total, status and condition breakdown
 *   GET /api/reports/assets/by-category        — asset count per category
 *   GET /api/reports/assets/by-department      — asset count per department
 *   GET /api/reports/assets/by-location        — asset count per location
 *   GET /api/reports/assets/expiring-warranties — paginated expiring warranties
 *   GET /api/reports/assets/value              — partial asset value summary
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
