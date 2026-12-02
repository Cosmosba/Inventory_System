/**
 * Import Routes — Stage 5.7.1 / 5.7.2
 *
 * Base path: /api/imports  (mounted in app.ts)
 *
 * Routes
 * ------
 *   GET  /template/:category   — download a template workbook
 *   POST /parse                — upload and parse a workbook (no DB writes)
 *   POST /batches              — parse upload, persist batch + rows
 *   GET  /batches              — list import batches (paginated)
 *   GET  /batches/:batchId     — get a single batch with its rows
 *
 * Authentication and authorization follow the same chain used by every other
 * protected route in this application:
 *   requireAuth → requirePasswordChanged → requirePermission(name)
 *
 * Template download requires imports.view (both ADMIN and IT_STAFF).
 * Workbook parsing requires imports.execute (both ADMIN and IT_STAFF).
 * Batch creation requires imports.execute.
 * Batch retrieval requires imports.view.
 *
 * The validateOrigin middleware is applied globally in app.ts, so it covers
 * the POST routes automatically.
 */

import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { requirePasswordChanged } from "../middleware/requirePasswordChanged.js";
import { requirePermission } from "../middleware/requirePermission.js";
import { uploadExcel } from "../middleware/uploadExcel.js";
import {
  downloadTemplateHandler,
  parseUploadHandler,
  uploadErrorHandler,
  createBatchHandler,
  listBatchesHandler,
  getBatchByIdHandler,
  validateBatchHandler,
} from "../controllers/importController.js";

const router = Router();

// ---------------------------------------------------------------------------
// Template download
// ---------------------------------------------------------------------------

router.get(
  "/template/:category",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  downloadTemplateHandler
);

// ---------------------------------------------------------------------------
// Workbook parse (structural validation only — no DB writes)
// ---------------------------------------------------------------------------

router.post(
  "/parse",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  uploadExcel.single("file"),
  parseUploadHandler,
  uploadErrorHandler
);

// ---------------------------------------------------------------------------
// Batch management (Stage 5.7.2)
// ---------------------------------------------------------------------------

// Create a batch from an uploaded workbook (persists to DB)
router.post(
  "/batches",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  uploadExcel.single("file"),
  createBatchHandler,
  uploadErrorHandler
);

// List all batches (paginated)
router.get(
  "/batches",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  listBatchesHandler
);

// Get a single batch with its rows
router.get(
  "/batches/:batchId",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  getBatchByIdHandler
);

// Validate a PENDING batch (read-only preview)
router.post(
  "/batches/:batchId/validate",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  validateBatchHandler
);

export default router;
