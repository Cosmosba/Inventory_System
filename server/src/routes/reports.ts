/**
 * Reports Routes — Stage 5.8.1 + 5.8.2 + 5.8.3 + 5.8.4
 *
 * Base path: /api/reports  (mounted in app.ts)
 *
 * All endpoints require:
 *   requireAuth → requirePasswordChanged → requirePermission("reports.view")
 *
 * Routes
 * ------
 *   GET /assets/summary              — total, status and condition breakdown
 *   GET /assets/by-category          — asset count per category
 *   GET /assets/by-department        — asset count per department
 *   GET /assets/by-location          — asset count per location
 *   GET /assets/expiring-warranties  — paginated expiring warranties
 *   GET /assets/value                — partial asset value summary
 *   GET /assets/:assetId/lifecycle   — per-asset chronological event timeline
 *   GET /stock/summary               — stock item counts and quantities
 *   GET /stock/movements             — movement quantities by type
 *   GET /purchases/summary           — purchase counts and values by status
 *   GET /purchases/outstanding       — confirmed purchases with open items
 *   GET /purchases/by-vendor         — purchase activity grouped by vendor
 *   GET /assignments/summary         — open, created, returned, total activity
 *   GET /maintenance/summary         — status breakdown, repair cost, avg resolution
 *   GET /maintenance/workload        — open counts by status and technician
 */

import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { requirePasswordChanged } from "../middleware/requirePasswordChanged.js";
import { requirePermission } from "../middleware/requirePermission.js";
import {
  getAssetSummaryHandler,
  getAssetsByCategoryHandler,
  getAssetsByDepartmentHandler,
  getAssetsByLocationHandler,
  getExpiringWarrantiesHandler,
  getAssetValueHandler,
  getStockSummaryHandler,
  getStockMovementSummaryHandler,
  getPurchaseSummaryHandler,
  getOutstandingPurchasesHandler,
  getVendorPurchaseActivityHandler,
  getAssignmentSummaryHandler,
  getMaintenanceSummaryHandler,
  getMaintenanceWorkloadHandler,
  getAssetLifecycleHandler,
} from "../controllers/reportingController.js";

const router = Router();

router.get(
  "/assets/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetSummaryHandler
);

router.get(
  "/assets/by-category",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetsByCategoryHandler
);

router.get(
  "/assets/by-department",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetsByDepartmentHandler
);

router.get(
  "/assets/by-location",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetsByLocationHandler
);

router.get(
  "/assets/expiring-warranties",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getExpiringWarrantiesHandler
);

router.get(
  "/assets/value",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetValueHandler
);

// NOTE: /assets/:assetId/lifecycle must be registered AFTER all static /assets/* routes
// to prevent the :assetId segment from shadowing static path segments.
router.get(
  "/assets/:assetId/lifecycle",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssetLifecycleHandler
);

router.get(
  "/stock/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getStockSummaryHandler
);

router.get(
  "/stock/movements",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getStockMovementSummaryHandler
);

router.get(
  "/purchases/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getPurchaseSummaryHandler
);

router.get(
  "/purchases/outstanding",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getOutstandingPurchasesHandler
);

router.get(
  "/purchases/by-vendor",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getVendorPurchaseActivityHandler
);

router.get(
  "/assignments/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getAssignmentSummaryHandler
);

router.get(
  "/maintenance/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getMaintenanceSummaryHandler
);

router.get(
  "/maintenance/workload",
  requireAuth,
  requirePasswordChanged,
  requirePermission("reports.view"),
  getMaintenanceWorkloadHandler
);

export default router;
