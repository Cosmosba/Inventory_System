/**
 * Import Execution Controller — Stage 5.7.4
 *
 * POST /api/imports/batches/:batchId/execute
 *   Synchronously executes a validated PENDING or PENDING_RETRY batch.
 *   Requires: imports.execute permission.
 *
 * POST /api/imports/batches/:batchId/retry
 *   Resets a FAILED batch to PENDING_RETRY for re-execution.
 *   Requires: imports.execute permission.
 *
 * HTTP response semantics:
 *   200  COMPLETED
 *   207  COMPLETED_WITH_ERRORS
 *   409  Batch not in executable state / already in progress / max attempts
 *   422  Validation errors (wrong status, etc.)
 *   500  FAILED — two sub-codes:
 *          EXECUTION_ABORTED_CONFIRMED  (batch is FAILED in DB)
 *          EXECUTION_ABORTED_UNCERTAIN  (DB unreachable, batch remains IN_PROGRESS)
 */

import type { Request, Response } from "express";
import { z } from "zod";
import { executeBatch, ImportExecutionError } from "../services/importExecutionService.js";
import { resetBatchForRetry, getBatchById, ImportBatchServiceError } from "../services/importBatchService.js";

const MAX_ATTEMPTS = 3;

const batchIdParamSchema = z.object({
  batchId: z.string().uuid("batchId must be a valid UUID"),
});

// ---------------------------------------------------------------------------
// Execute handler
// ---------------------------------------------------------------------------

export async function executeBatchHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { batchId } = parsed.data;
  const userId: string | null = req.user!.id;

  // Verify batch exists and is in an executable state before attempting lease
  let batch;
  try {
    batch = await getBatchById(batchId);
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }

  const executableStatuses = new Set(["PENDING", "PENDING_RETRY", "IN_PROGRESS"]);
  if (!executableStatuses.has(batch.status)) {
    res.status(409).json({
      success: false,
      code:    "BATCH_NOT_EXECUTABLE",
      message: `Batch is in ${batch.status} state and cannot be executed.`,
    });
    return;
  }

  try {
    const outcome = await executeBatch(batchId, userId);

    if (outcome.status === "COMPLETED") {
      res.status(200).json({
        success: true,
        code:    "COMPLETED",
        message: "Import completed successfully. All rows were processed.",
        data:    { batchId, status: "COMPLETED" },
      });
      return;
    }

    if (outcome.status === "COMPLETED_WITH_ERRORS") {
      res.status(207).json({
        success: true,
        code:    "COMPLETED_WITH_ERRORS",
        message: "Import completed with errors. Some rows failed; review the batch for details.",
        data:    { batchId, status: "COMPLETED_WITH_ERRORS" },
      });
      return;
    }

    // FAILED
    if (outcome.confirmed) {
      res.status(500).json({
        success: false,
        code:    "EXECUTION_ABORTED_CONFIRMED",
        message: `Import execution was aborted. The batch has been marked FAILED. ${outcome.errorMessage}`,
        data:    { batchId, status: "FAILED" },
      });
    } else {
      res.status(500).json({
        success: false,
        code:    "EXECUTION_ABORTED_UNCERTAIN",
        message: `Import execution was aborted and the database could not be updated. The batch may still be IN_PROGRESS. ${outcome.errorMessage}`,
        data:    { batchId, status: "UNCERTAIN" },
      });
    }

  } catch (err) {
    if (err instanceof ImportExecutionError) {
      if (
        err.code === "ALREADY_IN_PROGRESS" ||
        err.code === "MAX_ATTEMPTS_REACHED" ||
        err.code === "INVALID_STATUS" ||
        err.code === "BATCH_NOT_FOUND"
      ) {
        res.status(409).json({ success: false, code: err.code, message: err.message });
        return;
      }
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Retry handler
// ---------------------------------------------------------------------------

export async function retryBatchHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { batchId } = parsed.data;

  try {
    const result = await resetBatchForRetry(batchId, MAX_ATTEMPTS);
    res.status(200).json({
      success: true,
      message: `Batch reset for retry. ${result.rowsReset} failed row(s) reset to PENDING.`,
      data:    { batch: result.batch, rowsReset: result.rowsReset },
    });
  } catch (err) {
    if (err instanceof ImportBatchServiceError) {
      if (err.code === "BATCH_NOT_FOUND") {
        res.status(404).json({ success: false, message: err.message });
        return;
      }
      if (err.code === "INVALID_TRANSITION" || err.code === "MAX_ATTEMPTS_REACHED") {
        res.status(409).json({ success: false, code: err.code, message: err.message });
        return;
      }
    }
    throw err;
  }
}
