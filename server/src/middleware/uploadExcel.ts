/**
 * Excel Upload Middleware — Stage 5.7.1
 *
 * Configures multer for secure in-memory Excel file uploads.
 *
 * Security measures
 * -----------------
 * 1. Memory storage only — no files are written to disk.
 * 2. File size capped at MAX_UPLOAD_BYTES (configurable, default 10 MB).
 * 3. File count limited to 1 per request.
 * 4. MIME type pre-filter — multer calls fileFilter before buffering; only
 *    the two Excel MIME types are allowed at this stage.  The actual workbook
 *    content is validated separately by the OOXML parser (defence in depth).
 * 5. File extension check in fileFilter — rejects non-.xlsx extensions.
 * 6. Original filename is never used for any filesystem operation (memory
 *    storage never touches the disk).
 * 7. Field name is fixed ("file") — multer ignores any other field.
 * 8. Field-name size capped at 100 bytes, field (non-file) value size capped
 *    at 1 KB to limit header-abuse surface.
 *
 * MIME types accepted
 * -------------------
 *   application/vnd.openxmlformats-officedocument.spreadsheetml.sheet  (.xlsx)
 *   application/vnd.ms-excel  (.xls — accepted at MIME level but the OOXML
 *     parser will reject the content if it is not an Open XML workbook)
 *   application/octet-stream  — some clients send this for all binary files;
 *     extension check provides the second gate.
 *
 * The definitive structural check happens inside the xlsx parser, which
 * inspects the ZIP/OOXML structure regardless of the declared MIME type.
 */

import multer from "multer";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum accepted upload size in bytes (10 MB). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** The form-field name the client must use for the file. */
export const UPLOAD_FIELD_NAME = "file";

/** MIME types accepted at the multer filter stage. */
const ACCEPTED_MIME_TYPES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/octet-stream",
]);

/** Accepted file extension (lower-cased). */
const ACCEPTED_EXTENSION = ".xlsx";

// ---------------------------------------------------------------------------
// Multer instance
// ---------------------------------------------------------------------------

/**
 * Multer middleware configured for single-file Excel uploads.
 *
 * Usage in a route:
 *   router.post("/", requireAuth, uploadExcel.single("file"), handler);
 *
 * After this middleware, `req.file.buffer` contains the raw workbook bytes.
 * `req.file` is undefined if no file was provided (the handler must check).
 */
export const uploadExcel = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize:      MAX_UPLOAD_BYTES,
    files:         1,
    fields:        5,         // allow a small number of accompanying text fields
    fieldNameSize: 100,
    fieldSize:     1024,      // 1 KB max per non-file field value
  },

  fileFilter(_req, file, cb) {
    // Extension check — originalname is client-supplied and cannot be trusted
    // as a path, but its extension is a useful early-rejection gate.
    const lowerName = file.originalname.toLowerCase();
    if (!lowerName.endsWith(ACCEPTED_EXTENSION)) {
      cb(
        Object.assign(new Error(
          `Only .xlsx files are accepted. Received: "${file.originalname}".`
        ), { code: "INVALID_EXTENSION" })
      );
      return;
    }

    // MIME type check — a second early gate before buffering begins.
    if (!ACCEPTED_MIME_TYPES.has(file.mimetype)) {
      cb(
        Object.assign(new Error(
          `Unsupported file type: "${file.mimetype}". Only .xlsx workbooks are accepted.`
        ), { code: "INVALID_MIME_TYPE" })
      );
      return;
    }

    cb(null, true);
  },
});
