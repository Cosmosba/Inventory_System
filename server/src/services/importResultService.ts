/**
 * Import Result Service — Stage 5.7.8
 *
 * Provides structured result retrieval and CSV error-report generation for
 * completed and partially completed import batches.
 *
 * No new dependencies are introduced.  CSV is produced with Node built-ins.
 * The existing xlsxBuilder is NOT used here — a plain CSV is simpler,
 * dependency-free, and sufficient for an error report.
 *
 * Sensitive data policy:
 *   - resolvedData (internal FK UUIDs) is never included in result responses.
 *   - rawData is included as-is (original Excel values).
 *   - errorMessage is included for failed/skipped rows.
 *   - No stack traces, SQL errors or internal paths are exposed.
 */

import prisma from "../config/database.js";
import { ImportBatchServiceError } from "./importBatchService.js";
import type { ImportBatchStatus, ImportRowStatus } from "../../generated/prisma/enums.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RowResult {
  rowId: string;
  rowNumber: number;
  status: ImportRowStatus;
  /** Original Excel values. resolvedData is intentionally excluded. */
  rawData: Record<string, unknown>;
  errorMessage: string | null;
  /**
   * What execution did with supplied values it could not use verbatim, e.g.
   * { assetTag: { supplied, assigned, outcome, reason, message } } (F-6).
   * Null when there is nothing to report.
   */
  executionNotes: unknown;
  createdEntityId: string | null;
}

export interface BatchResult {
  batchId: string;
  fileName: string;
  entityType: string;
  status: ImportBatchStatus;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  skippedRows: number;
  pendingRows: number;
  completedAt: Date | null;
  executionError: string | null;
  rows: RowResult[];
}

// ---------------------------------------------------------------------------
// getBatchResult
// ---------------------------------------------------------------------------

/**
 * Returns a structured result for a batch.  Loads all rows — intended for
 * completed or partially completed batches where the row count is bounded.
 * For very large batches, callers should use listBatchRows with pagination.
 */
export async function getBatchResult(batchId: string): Promise<BatchResult> {
  const batch = await prisma.importBatch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      fileName: true,
      entityType: true,
      status: true,
      totalRows: true,
      successfulRows: true,
      failedRows: true,
      completedAt: true,
      executionError: true,
      rows: {
        select: {
          id: true,
          rowNumber: true,
          status: true,
          rawData: true,
          // resolvedData intentionally excluded from result responses
          errorMessage: true,
          executionNotes: true,
          createdEntityId: true,
        },
        orderBy: { rowNumber: "asc" },
      },
    },
  });

  if (!batch) {
    throw new ImportBatchServiceError(
      `Import batch "${batchId}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  const skippedRows = batch.rows.filter((r) => r.status === "SKIPPED").length;
  const pendingRows  = batch.rows.filter((r) => r.status === "PENDING").length;

  return {
    batchId: batch.id,
    fileName: batch.fileName,
    entityType: batch.entityType,
    status: batch.status,
    totalRows: batch.totalRows,
    successfulRows: batch.successfulRows,
    failedRows: batch.failedRows,
    skippedRows,
    pendingRows,
    completedAt: batch.completedAt,
    executionError: batch.executionError,
    rows: batch.rows.map((r) => ({
      rowId: r.id,
      rowNumber: r.rowNumber,
      status: r.status,
      rawData: r.rawData as Record<string, unknown>,
      errorMessage: r.errorMessage,
      executionNotes: r.executionNotes ?? null,
      createdEntityId: r.createdEntityId,
    })),
  };
}

// ---------------------------------------------------------------------------
// buildErrorReportCsv
// ---------------------------------------------------------------------------

/**
 * Builds a UTF-8 CSV buffer containing only failed and skipped rows.
 * Columns: Row Number, Status, Error Message, plus all rawData keys found
 * across the failed/skipped rows.
 *
 * Returns null if there are no failed or skipped rows (nothing to report).
 */
export async function buildErrorReportCsv(batchId: string): Promise<Buffer | null> {
  const batch = await prisma.importBatch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      rows: {
        where: { status: { in: ["FAILED", "SKIPPED"] } },
        select: {
          rowNumber: true,
          status: true,
          rawData: true,
          errorMessage: true,
        },
        orderBy: { rowNumber: "asc" },
      },
    },
  });

  if (!batch) {
    throw new ImportBatchServiceError(
      `Import batch "${batchId}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  if (batch.rows.length === 0) return null;

  // Collect all rawData keys across failed/skipped rows
  const rawDataKeys = new Set<string>();
  for (const row of batch.rows) {
    const rd = row.rawData as Record<string, unknown>;
    for (const k of Object.keys(rd)) rawDataKeys.add(k);
  }
  const dataColumns = Array.from(rawDataKeys);

  // Build CSV
  const csvEscape = (v: unknown): string => {
    const s = v === null || v === undefined ? "" : String(v);
    // Wrap in quotes if contains comma, quote, newline
    if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headers = ["Row Number", "Status", "Error Message", ...dataColumns];
  const lines: string[] = [headers.map(csvEscape).join(",")];

  for (const row of batch.rows) {
    const rd = row.rawData as Record<string, unknown>;
    const cells = [
      csvEscape(row.rowNumber),
      csvEscape(row.status),
      csvEscape(row.errorMessage ?? ""),
      ...dataColumns.map((k) => csvEscape(rd[k] ?? "")),
    ];
    lines.push(cells.join(","));
  }

  return Buffer.from(lines.join("\r\n"), "utf8");
}
