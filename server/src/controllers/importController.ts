/**
 * Import Controller — Stage 5.7.1 / 5.7.2
 *
 * Handles:
 *   GET  /api/imports/template/:category  — download an Excel template
 *   POST /api/imports/parse               — upload and structurally parse a workbook
 *   POST /api/imports/batches             — parse upload and persist batch + rows
 *   GET  /api/imports/batches             — list import batches (paginated)
 *   GET  /api/imports/batches/:batchId    — get a single batch with its rows
 *
 * Complete import execution (writing business records) is out of scope for
 * Stage 5.7.2 and will be added in later sub-stages.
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
  listBatches,
  ImportBatchServiceError,
} from "../services/importBatchService.js";
import { validateBatch } from "../services/importValidationService.js";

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

const listBatchesQuerySchema = z.object({
  entityType:       z.string().max(100).optional(),
  status:           z.enum(["PENDING","IN_PROGRESS","COMPLETED","COMPLETED_WITH_ERRORS","FAILED"]).optional(),
  importedByUserId: z.string().uuid().optional(),
  page:             z.coerce.number().int().min(1).default(1),
  pageSize:         z.coerce.number().int().min(1).max(100).default(20),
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
