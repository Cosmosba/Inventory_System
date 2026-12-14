/**
 * Reports Routes — Stage 5.8.1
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

export default router;
