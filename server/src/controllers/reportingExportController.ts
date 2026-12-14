/**
 * Reporting Export Controller — Stage 5.8.6
 *
 * Handles:
 *   GET /api/reports/exports/:reportType?format=csv|xlsx[&filters…]
 *
 * Required permission: reports.export (chained after requireAuth +
 * requirePasswordChanged by the route).
 *
 * Flow
 * ----
 * 1. Validate path params (reportType) and query (format + per-report filters).
 * 2. Preflight count — reject with 400 EXPORT_LIMIT_EXCEEDED if the row count
 *    would exceed the limit for the chosen format.  Never truncated.
 * 3. CSV path: stream with `res.write` using a cursor-paginated iterator.
 *    Backpressure respected via `drain`.  Client-disconnect watched via
 *    `res.on('close')` — the iterator exits early when the socket is gone.
 *    Database or iteration errors AFTER headers were sent destroy the socket
 *    with an error; no second response is attempted.
 * 4. XLSX path: acquire a concurrency slot (503 Service Unavailable with
 *    `Retry-After` when at capacity), collect rows into a buffer, build the
 *    workbook, send it, release the slot.  Errors raise before any response
 *    byte is written.
 */

import type { Request, Response } from "express";
import { z } from "zod";
import {
  REPORT_TYPES,
  getReportDefinition,
  renderRowAsCsvCells,
  renderRowAsXlsxCells,
  type ReportType,
} from "../services/reportingExportService.js";
import {
  escapeCsvText,
  formatCsvRow,
  formatCsvHeaderRow,
} from "../utils/csvWriter.js";
import { buildXlsxBuffer } from "../utils/xlsxBuilder.js";
import {
  tryAcquireXlsxSlot,
  releaseXlsxSlot,
  MAX_CONCURRENT_XLSX,
} from "../utils/exportConcurrency.js";

// ---------------------------------------------------------------------------
// Public policy constants
// ---------------------------------------------------------------------------

export const EXPORT_LIMIT_CSV  = 50_000;
export const EXPORT_LIMIT_XLSX = 20_000;

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const reportTypeParamSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
});

const formatSchema = z.enum(["csv", "xlsx"]).default("csv");

// ---------------------------------------------------------------------------
// Filename
// ---------------------------------------------------------------------------

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10).replace(/-/g, "");
}

// Safe filename: alphanumerics, dashes, dot.  Everything else stripped.
function sanitiseFilename(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]/g, "");
}

function buildFilename(
  base: string,
  range: string | undefined,
  ext: "csv" | "xlsx",
): string {
  const stamp = todayStamp();
  const parts = [base, range ?? stamp].filter(Boolean);
  return sanitiseFilename(`${parts.join("-")}.${ext}`);
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

/**
 * GET /api/reports/exports/:reportType
 *
 * Validated path/query → preflight count → CSV stream OR XLSX buffered.
 * Never truncates.  Never sends a second response after streaming starts.
 */
export async function getReportExportHandler(
  req: Request,
  res: Response,
): Promise<void> {
  // --- Validate path --------------------------------------------------------
  const pathParsed = reportTypeParamSchema.safeParse(req.params);
  if (!pathParsed.success) {
    res.status(400).json({
      success: false,
      message: "Unknown report type.",
      errors: pathParsed.error.flatten().fieldErrors,
    });
    return;
  }
  const reportType: ReportType = pathParsed.data.reportType;

  // --- Validate query: format + report-specific filters ---------------------
  const { format: rawFormat, ...rawFilters } = req.query as Record<string, unknown>;
  const formatParsed = formatSchema.safeParse(rawFormat ?? "csv");
  if (!formatParsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid format. Use 'csv' or 'xlsx'.",
      errors: { format: formatParsed.error.flatten().formErrors },
    });
    return;
  }
  const format = formatParsed.data;

  const def = getReportDefinition(reportType);
  const filterParsed = def.parseFilter(rawFilters);
  if (!filterParsed.ok) {
    res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: filterParsed.errors,
    });
    return;
  }
  const filter = filterParsed.filter;

  // --- Preflight row count --------------------------------------------------
  const limit = format === "csv" ? EXPORT_LIMIT_CSV : EXPORT_LIMIT_XLSX;
  const rowCount = await def.count(filter);
  if (rowCount > limit) {
    res.status(400).json({
      success: false,
      message: "Export is too large. Refine your filters and try again.",
      code: "EXPORT_LIMIT_EXCEEDED",
      data: { rowCount, limit, format, reportType },
    });
    return;
  }

  // --- Filename -------------------------------------------------------------
  const rangeSuffix = def.filenameRange ? def.filenameRange(filter) : undefined;
  const filename = buildFilename(def.filenameBase, rangeSuffix, format);

  // --- Dispatch -------------------------------------------------------------
  if (format === "csv") {
    await handleCsvStream(req, res, def, filter, filename);
  } else {
    await handleXlsxBuffered(res, def, filter, filename);
  }
}

// ---------------------------------------------------------------------------
// CSV streaming
// ---------------------------------------------------------------------------

async function handleCsvStream(
  req: Request,
  res: Response,
  def: ReturnType<typeof getReportDefinition>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  filter: any,
  filename: string,
): Promise<void> {
  // A note on quoting the filename: `sanitiseFilename` strips every character
  // that would need escaping in Content-Disposition, so a simple quoted form
  // is safe.
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.status(200);

  // Client-disconnect tracking.  Once this flips, we stop fetching more rows.
  let clientGone = false;
  const onClose = () => { clientGone = true; };
  res.once("close", onClose);

  // Header row.
  if (!safeWrite(res, formatCsvHeaderRow(def.columns.map((c) => c.header)))) {
    await waitForDrain(res);
  }

  try {
    let written = 0;
    for await (const row of def.iterate(filter)) {
      if (clientGone || res.writableEnded || res.destroyed) break;
      // Defence in depth: the preflight count may race under concurrent
      // writes (row-level reports use a cursor stream separate from the
      // count query).  If the actual stream would exceed the policy limit,
      // destroy the socket — headers are already flushed, so there is no
      // way to return a clean 400.  A broken-download signal is the honest
      // outcome.
      if (written + 1 > EXPORT_LIMIT_CSV) {
        if (!res.writableEnded && !res.destroyed) {
          res.destroy(new Error(
            `CSV export exceeded ${EXPORT_LIMIT_CSV}-row limit mid-stream (preflight raced with concurrent writes).`,
          ));
        }
        return;
      }
      const cells = renderRowAsCsvCells(def, row);
      const line = formatCsvRow(cells);
      if (!safeWrite(res, line)) {
        // Backpressure — await drain, re-check client state after.
        await waitForDrain(res);
        if (clientGone || res.writableEnded || res.destroyed) break;
      }
      written += 1;
    }
    if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  } catch (err) {
    // After headers were sent, we cannot emit a 500 JSON body.  The honest
    // path is to destroy the socket with the error so the client gets a
    // broken-download signal rather than a silently-truncated file.
    if (!res.writableEnded && !res.destroyed) {
      res.destroy(err instanceof Error ? err : new Error(String(err)));
    }
    // Not rethrown: the app error handler would attempt a second response.
    console.error("CSV export failed mid-stream:", err);
  } finally {
    res.removeListener("close", onClose);
  }
  // Explicit reference to req so lint rules see it in use.
  void req;
}

function safeWrite(res: Response, chunk: string): boolean {
  if (res.writableEnded || res.destroyed) return true;
  return res.write(chunk);
}

async function waitForDrain(res: Response): Promise<void> {
  if (res.writableEnded || res.destroyed) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      res.off("drain", done);
      res.off("close", done);
      resolve();
    };
    res.once("drain", done);
    // If the client leaves mid-drain, don't hang forever.
    res.once("close", done);
  });
}

// ---------------------------------------------------------------------------
// XLSX buffered
// ---------------------------------------------------------------------------

async function handleXlsxBuffered(
  res: Response,
  def: ReturnType<typeof getReportDefinition>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  filter: any,
  filename: string,
): Promise<void> {
  if (!tryAcquireXlsxSlot()) {
    res.setHeader("Retry-After", "10");
    res.status(503).json({
      success: false,
      message: "Too many XLSX exports running. Try again in a few seconds.",
      code: "EXPORT_CONCURRENCY_LIMIT",
      data: { maxConcurrent: MAX_CONCURRENT_XLSX },
    });
    return;
  }

  try {
    const rows: string[][] = [];
    for await (const row of def.iterate(filter)) {
      // Stop work for a disconnected client so the slot is freed promptly.
      if (res.destroyed) return;
      // Exactly EXPORT_LIMIT_XLSX rows are allowed; reject only when this row
      // would be one more than that.  No response byte has been written yet.
      if (rows.length + 1 > EXPORT_LIMIT_XLSX) {
        res.status(400).json({
          success: false,
          message: "Export is too large. Refine your filters and try again.",
          code: "EXPORT_LIMIT_EXCEEDED",
          data: {
            rowCount: rows.length + 1,
            limit: EXPORT_LIMIT_XLSX,
            format: "xlsx",
            reportType: def.reportType,
          },
        });
        return;
      }
      rows.push(renderRowAsXlsxCells(def, row));
    }

    // Sheet name capped at Excel's 31-char limit; strip ':\/?*[]' which Excel
    // forbids in sheet names.
    const sheetName = (def.filenameBase.replace(/[\\/?*\[\]:]/g, "-")).slice(0, 31);

    const buffer = buildXlsxBuffer({
      sheetName,
      columns: def.columns.map((c) => ({ header: c.header, width: 22 })),
      exampleRows: rows,
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Length", buffer.length);
    res.status(200).end(buffer);
  } finally {
    releaseXlsxSlot();
  }
}

// Unused in the controller but exported for tests that want to compose a
// filename check without rebuilding the policy.
export const _internal = {
  buildFilename,
  sanitiseFilename,
  escapeCsvText,
};
