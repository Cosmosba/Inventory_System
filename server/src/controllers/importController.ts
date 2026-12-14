/**
 * Import Controller — Stage 5.7.8
 *
 * Handles:
 *   GET  /api/imports/template/:category           — download an Excel template
 *   POST /api/imports/parse                        — upload and structurally parse a workbook
 *   POST /api/imports/batches                      — parse upload and persist batch + rows
 *   GET  /api/imports/batches                      — list import batches (paginated, filterable)
 *   GET  /api/imports/batches/:batchId             — get a single batch with all rows
 *   GET  /api/imports/batches/:batchId/summary     — batch metadata + progress (no rows)
 *   GET  /api/imports/batches/:batchId/rows        — paginated, filterable row listing
 *   GET  /api/imports/batches/:batchId/rows/:rowId — single row detail
 *   GET  /api/imports/batches/:batchId/result      — structured result summary
 *   GET  /api/imports/batches/:batchId/errors.csv  — CSV error report (failed/skipped rows)
 */

import type { Request, Response } from "express";
import { z } from "zod";
import {
  buildTemplateBuffer,
  templateFilename,
  isImportCategory,
  IMPORT_CATEGORIES,
  type ImportCategory,
} from "../services/importTemplateService.js";
import { parseXlsx, XlsxParseError } from "../utils/xlsxParser.js";
import { MAX_UPLOAD_BYTES, UPLOAD_FIELD_NAME } from "../middleware/uploadExcel.js";
import {
  createBatch,
  getBatchById,
  getBatchSummary,
  listBatches,
  listBatchRows,
  getBatchRowById,
  ImportBatchServiceError,
} from "../services/importBatchService.js";
import {
  getBatchResult,
  buildErrorReportCsv,
} from "../services/importResultService.js";
import { validateBatch } from "../services/importValidationService.js";

/**
 * Maximum number of data rows accepted per import batch.
 * A 10 MB xlsx could contain thousands of rows; this cap prevents
 * unbounded synchronous execution.
 */
export const MAX_IMPORT_ROWS = 1000;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const categoryParamSchema = z.object({
  category: z.string(),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Map a multer or upload error to an appropriate HTTP status and message.
 * Returns null if the error is unrecognised (caller should re-throw).
 */
function handleUploadError(err: unknown, res: Response): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: string; message?: string };

  if (e.code === "LIMIT_FILE_SIZE") {
    const limitMb = (MAX_UPLOAD_BYTES / (1024 * 1024)).toFixed(0);
    res.status(413).json({
      success: false,
      code: "FILE_TOO_LARGE",
      message: `The uploaded file exceeds the maximum allowed size of ${limitMb} MB.`,
    });
    return true;
  }
  if (e.code === "LIMIT_UNEXPECTED_FILE") {
    res.status(400).json({
      success: false,
      code: "UNEXPECTED_FIELD",
      message: `File must be uploaded in the "${UPLOAD_FIELD_NAME}" field.`,
    });
    return true;
  }
  if (e.code === "INVALID_EXTENSION" || e.code === "INVALID_MIME_TYPE") {
    res.status(415).json({
      success: false,
      code: e.code,
      message: e.message ?? "Unsupported file type.",
    });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/template/:category
 *
 * Returns a downloadable .xlsx template for the requested import category.
 * Requires: imports.view permission.
 */
export async function downloadTemplateHandler(req: Request, res: Response): Promise<void> {
  const parsed = categoryParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Validation failed", errors: parsed.error.flatten().fieldErrors });
    return;
  }

  const { category } = parsed.data;

  if (!isImportCategory(category)) {
    res.status(404).json({
      success: false,
      message: `Unknown import category "${category}". Valid categories: ${IMPORT_CATEGORIES.join(", ")}.`,
    });
    return;
  }

  const buffer = buildTemplateBuffer(category as ImportCategory);
  const filename = templateFilename(category as ImportCategory);

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Content-Length", buffer.length);
  res.setHeader("Cache-Control", "no-store");
  res.status(200).end(buffer);
}

/**
 * POST /api/imports/parse
 *
 * Accepts a multipart/form-data upload with a single .xlsx file in the "file"
 * field, parses it structurally, and returns the headers and row count.
 *
 * This endpoint performs NO database writes.  Its purpose is to let the client
 * validate a file before submitting it for execution.
 *
 * Returns:
 *   { success: true, data: { headers, rowCount, rows } }
 *
 * Requires: imports.execute permission.
 */
export async function parseUploadHandler(req: Request, res: Response): Promise<void> {
  // Multer errors arrive as Express errors; they are handled by the route's
  // error middleware.  Here we guard against multer not having run yet.
  const file = req.file;
  if (!file) {
    res.status(400).json({
      success: false,
      code: "NO_FILE",
      message: `No file was provided. Upload a .xlsx file in the "${UPLOAD_FIELD_NAME}" field.`,
    });
    return;
  }

  // Reject suspiciously small files (a valid .xlsx is at minimum ~1 KB)
  if (file.size < 100) {
    res.status(422).json({
      success: false,
      code: "FILE_TOO_SMALL",
      message: "The uploaded file is too small to be a valid .xlsx workbook.",
    });
    return;
  }

  try {
    const result = parseXlsx(file.buffer);
    res.status(200).json({
      success: true,
      data: {
        originalFilename: sanitizeFilename(file.originalname),
        headers: result.headers,
        rowCount: result.rowCount,
        rows: result.rows,
      },
    });
  } catch (err) {
    if (err instanceof XlsxParseError) {
      res.status(422).json({
        success: false,
        code: err.code,
        message: err.message,
      });
      return;
    }
    throw err;
  }
}

/**
 * Express error handler for multer upload errors.
 * Must be registered as a 4-argument error middleware on the route.
 */
export function uploadErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: (err?: unknown) => void
): void {
  if (handleUploadError(err, res)) return;
  next(err);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Return a safe version of an original filename for use in log messages and
 * API responses.  Strips any directory components and limits length.
 */
function sanitizeFilename(original: string): string {
  // Remove any path components — the original name is client-supplied
  const base = original.replace(/[/\\]/g, "_").replace(/\.\./g, "_");
  return base.slice(0, 255);
}

// ---------------------------------------------------------------------------
// Batch schemas
// ---------------------------------------------------------------------------

const batchIdParamSchema = z.object({
  batchId: z.string().uuid("batchId must be a valid UUID"),
});

const batchRowParamSchema = z.object({
  batchId: z.string().uuid("batchId must be a valid UUID"),
  rowId:   z.string().uuid("rowId must be a valid UUID"),
});

const listBatchesQuerySchema = z.object({
  entityType:       z.string().max(100).optional(),
  status:           z.enum(["PENDING","PENDING_RETRY","IN_PROGRESS","COMPLETED","COMPLETED_WITH_ERRORS","FAILED"]).optional(),
  importedByUserId: z.string().uuid().optional(),
  createdAfter:     z.coerce.date().optional(),
  createdBefore:    z.coerce.date().optional(),
  page:             z.coerce.number().int().min(1).default(1),
  pageSize:         z.coerce.number().int().min(1).max(100).default(20),
});

const listRowsQuerySchema = z.object({
  status:   z.enum(["PENDING","SUCCESS","FAILED","SKIPPED"]).optional(),
  page:     z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------------------------------------------------------------------------
// Batch handlers
// ---------------------------------------------------------------------------

/**
 * POST /api/imports/batches
 *
 * Accepts a multipart/form-data upload with a single .xlsx file, parses it,
 * creates an ImportBatch record and one ImportRow per data row in a single
 * transaction.  Returns the created batch summary.
 *
 * Requires: imports.execute permission.
 */
export async function createBatchHandler(req: Request, res: Response): Promise<void> {
  const file = req.file;
  if (!file) {
    res.status(400).json({
      success: false,
      code: "NO_FILE",
      message: `No file was provided. Upload a .xlsx file in the "${UPLOAD_FIELD_NAME}" field.`,
    });
    return;
  }

  if (file.size < 100) {
    res.status(422).json({
      success: false,
      code: "FILE_TOO_SMALL",
      message: "The uploaded file is too small to be a valid .xlsx workbook.",
    });
    return;
  }

  // Require a known category to be supplied as a query or body parameter.
  const rawCategory =
    (req.body as Record<string, unknown>)?.["category"] ??
    (req.query as Record<string, unknown>)?.["category"];

  if (typeof rawCategory !== "string" || !isImportCategory(rawCategory)) {
    res.status(400).json({
      success: false,
      code: "INVALID_CATEGORY",
      message: `A valid "category" parameter is required. Valid values: ${IMPORT_CATEGORIES.join(", ")}.`,
    });
    return;
  }

  const category = rawCategory as ImportCategory;

  let parseResult;
  try {
    parseResult = parseXlsx(file.buffer);
  } catch (err) {
    if (err instanceof XlsxParseError) {
      res.status(422).json({ success: false, code: err.code, message: err.message });
      return;
    }
    throw err;
  }

  if (parseResult.rowCount === 0) {
    res.status(422).json({
      success: false,
      code: "NO_DATA_ROWS",
      message: "The workbook contains no data rows (only a header row was found).",
    });
    return;
  }

  if (parseResult.rowCount > MAX_IMPORT_ROWS) {
    res.status(422).json({
      success: false,
      code: "TOO_MANY_ROWS",
      message: `The workbook contains ${parseResult.rowCount} data rows, which exceeds the maximum of ${MAX_IMPORT_ROWS} rows per import batch. Split the file into smaller batches.`,
    });
    return;
  }

  try {
    const batch = await createBatch({
      fileName:         sanitizeFilename(file.originalname),
      entityType:       category,
      importedByUserId: req.user!.id,
      rows: parseResult.rows.map((row, idx) => ({
        rowNumber: idx + 2,          // row 1 is headers; data starts at row 2
        rawData:   row as Record<string, unknown>,
      })),
    });

    res.status(201).json({
      success: true,
      message: "Import batch created successfully.",
      data: { batch },
    });
  } catch (err) {
    if (err instanceof ImportBatchServiceError) {
      res.status(422).json({ success: false, code: err.code, message: err.message });
      return;
    }
    throw err;
  }
}

/**
 * GET /api/imports/batches
 *
 * Returns a paginated list of import batches, newest-first.
 * Requires: imports.view permission.
 */
export async function listBatchesHandler(req: Request, res: Response): Promise<void> {
  const parsed = listBatchesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const result = await listBatches(parsed.data);
  res.status(200).json({ success: true, data: result });
}

/**
 * GET /api/imports/batches/:batchId
 *
 * Returns a single batch with all its rows.
 * Requires: imports.view permission.
 */
export async function getBatchByIdHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const batch = await getBatchById(parsed.data.batchId);
    res.status(200).json({ success: true, data: { batch } });
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}

/**
 * POST /api/imports/batches/:batchId/validate
 *
 * Runs read-only validation on an existing PENDING batch and returns a
 * preview of which rows are valid and which contain issues.
 *
 * This endpoint makes NO writes to the database.  It can be called
 * multiple times on the same PENDING batch; each call returns a fresh
 * result.  Row statuses, batch counters, batch status, audit records and
 * sequence numbers are never modified.
 *
 * Requires: imports.execute permission.
 */
export async function validateBatchHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  let batch;
  try {
    batch = await getBatchById(parsed.data.batchId);
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }

  if (batch.status !== "PENDING") {
    res.status(409).json({
      success: false,
      code:    "BATCH_NOT_IN_PENDING_STATE",
      message: `Batch is in ${batch.status} state. Only PENDING batches can be validated.`,
    });
    return;
  }

  const preview = await validateBatch(
    batch.id,
    batch.entityType,
    batch.fileName,
    batch.rows
  );

  if (preview.status === "HEADER_ERROR") {
    res.status(422).json({ success: false, code: "HEADER_ERROR", data: preview });
    return;
  }

  res.status(200).json({ success: true, data: preview });
}

// ---------------------------------------------------------------------------
// Batch summary (progress, no rows)
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/batches/:batchId/summary
 *
 * Returns batch metadata with live pending/skipped counts and progress
 * percentage.  Does not load row data — suitable for polling active batches.
 * Requires: imports.view permission.
 */
export async function getBatchSummaryHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const summary = await getBatchSummary(parsed.data.batchId);
    res.status(200).json({ success: true, data: { batch: summary } });
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Row listing (paginated, filterable)
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/batches/:batchId/rows
 *
 * Returns a paginated list of rows for a batch, ordered by rowNumber.
 * Supports filtering by status.  resolvedData is excluded from responses.
 * Requires: imports.view permission.
 */
export async function listBatchRowsHandler(req: Request, res: Response): Promise<void> {
  const paramParsed = batchIdParamSchema.safeParse(req.params);
  if (!paramParsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  paramParsed.error.flatten().fieldErrors,
    });
    return;
  }

  const queryParsed = listRowsQuerySchema.safeParse(req.query);
  if (!queryParsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  queryParsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const result = await listBatchRows({
      batchId:  paramParsed.data.batchId,
      status:   queryParsed.data.status,
      page:     queryParsed.data.page,
      pageSize: queryParsed.data.pageSize,
    });

    // Strip resolvedData from each row before sending
    const sanitized = {
      ...result,
      items: result.items.map(({ resolvedData: _rd, ...row }) => row),
    };

    res.status(200).json({ success: true, data: sanitized });
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Single row detail
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/batches/:batchId/rows/:rowId
 *
 * Returns a single row.  resolvedData is excluded.
 * Verifies the row belongs to the specified batch.
 * Requires: imports.view permission.
 */
export async function getBatchRowByIdHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchRowParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const row = await getBatchRowById(parsed.data.rowId);

    // Verify the row belongs to the requested batch
    if (row.batchId !== parsed.data.batchId) {
      res.status(404).json({
        success: false,
        message: `Row "${parsed.data.rowId}" does not belong to batch "${parsed.data.batchId}".`,
      });
      return;
    }

    // Strip resolvedData
    const { resolvedData: _rd, ...safeRow } = row;
    res.status(200).json({ success: true, data: { row: safeRow } });
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "ROW_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Batch result summary
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/batches/:batchId/result
 *
 * Returns a structured result for a batch including all row outcomes.
 * resolvedData is excluded.  Intended for completed/partially completed batches.
 * Requires: imports.view permission.
 */
export async function getBatchResultHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const result = await getBatchResult(parsed.data.batchId);
    res.status(200).json({ success: true, data: { result } });
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// CSV error report
// ---------------------------------------------------------------------------

/**
 * GET /api/imports/batches/:batchId/errors.csv
 *
 * Returns a downloadable CSV containing only failed and skipped rows.
 * Columns: Row Number, Status, Error Message, plus all rawData keys.
 * Returns 204 No Content if there are no failed or skipped rows.
 * Requires: imports.view permission.
 */
export async function getBatchErrorsCsvHandler(req: Request, res: Response): Promise<void> {
  const parsed = batchIdParamSchema.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors:  parsed.error.flatten().fieldErrors,
    });
    return;
  }

  try {
    const csv = await buildErrorReportCsv(parsed.data.batchId);

    if (csv === null) {
      res.status(204).end();
      return;
    }

    const safeName = `import-errors-${parsed.data.batchId.slice(0, 8)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    res.setHeader("Content-Length", csv.length);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).end(csv);
  } catch (err) {
    if (err instanceof ImportBatchServiceError && err.code === "BATCH_NOT_FOUND") {
      res.status(404).json({ success: false, message: err.message });
      return;
    }
    throw err;
  }
}
