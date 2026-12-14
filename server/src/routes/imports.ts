/**
 * Import Routes — Stage 5.7.8
 *
 * Base path: /api/imports  (mounted in app.ts)
 *
 * Routes
 * ------
 *   GET  /template/:category                   — download a template workbook
 *   POST /parse                                — upload and parse a workbook (no DB writes)
 *   POST /batches                              — parse upload, persist batch + rows
 *   GET  /batches                              — list import batches (paginated, filterable)
 *   GET  /batches/:batchId                     — get a single batch with all rows
 *   GET  /batches/:batchId/summary             — batch metadata + progress (no rows)
 *   GET  /batches/:batchId/rows                — paginated, filterable row listing
 *   GET  /batches/:batchId/rows/:rowId         — single row detail
 *   GET  /batches/:batchId/result              — structured result summary
 *   GET  /batches/:batchId/errors.csv          — CSV error report
 *   POST /batches/:batchId/validate            — validate a PENDING batch (read-only preview)
 *   POST /batches/:batchId/execute             — execute a PENDING or PENDING_RETRY batch
 *   POST /batches/:batchId/retry               — reset a FAILED batch for retry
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
  getBatchSummaryHandler,
  listBatchRowsHandler,
  getBatchRowByIdHandler,
  getBatchResultHandler,
  getBatchErrorsCsvHandler,
} from "../controllers/importController.js";
import {
  executeBatchHandler,
  retryBatchHandler,
} from "../controllers/importExecutionController.js";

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

// Batch metadata + progress counters (no rows loaded)
router.get(
  "/batches/:batchId/summary",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  getBatchSummaryHandler
);

// Paginated, filterable row listing
router.get(
  "/batches/:batchId/rows",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  listBatchRowsHandler
);

// Single row detail
router.get(
  "/batches/:batchId/rows/:rowId",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  getBatchRowByIdHandler
);

// Structured result summary
router.get(
  "/batches/:batchId/result",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  getBatchResultHandler
);

// CSV error report
router.get(
  "/batches/:batchId/errors.csv",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.view"),
  getBatchErrorsCsvHandler
);

// Validate a PENDING batch (read-only preview)
router.post(
  "/batches/:batchId/validate",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  validateBatchHandler
);

// Execute a PENDING or PENDING_RETRY batch (synchronous)
router.post(
  "/batches/:batchId/execute",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  executeBatchHandler
);

// Reset a FAILED batch for retry
router.post(
  "/batches/:batchId/retry",
  requireAuth,
  requirePasswordChanged,
  requirePermission("imports.execute"),
  retryBatchHandler
);

export default router;
