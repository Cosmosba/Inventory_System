/**
 * Import Batch Service — Stage 5.7.8 (updated)
 *
 * Additions over Stage 5.7.4:
 *   - listBatches extended with createdAfter/createdBefore date filters and
 *     importedBy user display info (username, email — no password hash).
 *   - getBatchSummary — lightweight batch metadata with pending/skipped counts
 *     and progress, without loading all rows.
 *   - listBatchRows — paginated, filterable row listing for a batch.
 *   - getBatchRowById — single row detail retrieval.
 *
 * Existing public API is unchanged in signature and behaviour.
 */

import prisma           from "../config/database.js";
import { writeAuditTx } from "./auditService.js";
import {
  buildPaginationResult,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
} from "../utils/pagination.js";
import type { PaginationResult } from "../utils/pagination.js";
import type {
  ImportBatchStatus,
  ImportRowStatus,
} from "../../generated/prisma/enums.js";

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class ImportBatchServiceError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "ImportBatchServiceError";
  }
}

// ---------------------------------------------------------------------------
// Status transition tables
// ---------------------------------------------------------------------------

const VALID_BATCH_TRANSITIONS: Record<ImportBatchStatus, ReadonlySet<ImportBatchStatus>> = {
  PENDING:               new Set<ImportBatchStatus>(["IN_PROGRESS"]),
  // PENDING_RETRY → IN_PROGRESS via acquireLease (normal retry path).
  // PENDING_RETRY → FAILED is also a valid lifecycle outcome: it occurs when
  // acquireLease throws MAX_ATTEMPTS_REACHED before any IN_PROGRESS transition
  // is attempted, and abortBatch writes FAILED directly via raw SQL, bypassing
  // this table.  That direct-SQL path is correct and intentional — it avoids
  // a spurious IN_PROGRESS transition when the batch is already exhausted.
  PENDING_RETRY:         new Set<ImportBatchStatus>(["IN_PROGRESS"]),
  IN_PROGRESS:           new Set<ImportBatchStatus>(["COMPLETED", "COMPLETED_WITH_ERRORS", "FAILED"]),
  COMPLETED:             new Set<ImportBatchStatus>([]),
  COMPLETED_WITH_ERRORS: new Set<ImportBatchStatus>([]),
  FAILED:                new Set<ImportBatchStatus>([]),
};

export const TERMINAL_BATCH_STATUSES: ReadonlySet<ImportBatchStatus> = new Set([
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
]);

const TERMINAL_ROW_STATUSES: ReadonlySet<ImportRowStatus> = new Set([
  "SUCCESS",
  "FAILED",
  "SKIPPED",
]);

export function isValidBatchTransition(
  from: ImportBatchStatus,
  to: ImportBatchStatus
): boolean {
  return (VALID_BATCH_TRANSITIONS[from] as Set<ImportBatchStatus>).has(to);
}

// ---------------------------------------------------------------------------
// Input / output types
// ---------------------------------------------------------------------------

export interface RawRowInput {
  rowNumber: number;
  rawData: Record<string, unknown>;
}

export interface CreateBatchInput {
  fileName: string;
  entityType: string;
  rows: RawRowInput[];
  importedByUserId: string;
}

export interface BatchUserInfo {
  id: string;
  username: string;
  email: string;
}

export interface BatchSummary {
  id: string;
  fileName: string;
  entityType: string;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  status: ImportBatchStatus;
  importedByUserId: string | null;
  importedBy: BatchUserInfo | null;
  createdAt: Date;
  completedAt: Date | null;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  executionAttempts: number;
  executionError: string | null;
}

/** Extended batch detail with derived progress counters. */
export interface BatchProgress extends BatchSummary {
  pendingRows: number;
  skippedRows: number;
  progressPercent: number | null;
}

export interface BatchDetail extends BatchSummary {
  rows: RowDetail[];
}

export interface RowDetail {
  id: string;
  batchId: string;
  rowNumber: number;
  rawData: unknown;
  resolvedData?: unknown;
  status: ImportRowStatus;
  errorMessage: string | null;
  /** Execution notes, e.g. supplied Asset Tag preserved/replaced (F-6). */
  executionNotes?: unknown;
  createdEntityId: string | null;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Prisma select shapes
// ---------------------------------------------------------------------------

const BATCH_SELECT = {
  id: true,
  fileName: true,
  entityType: true,
  totalRows: true,
  successfulRows: true,
  failedRows: true,
  status: true,
  importedByUserId: true,
  createdAt: true,
  completedAt: true,
  leaseToken: true,
  leaseExpiresAt: true,
  executionAttempts: true,
  executionError: true,
  importedBy: {
    select: { id: true, username: true, email: true },
  },
} as const;

const ROW_SELECT = {
  id: true,
  batchId: true,
  rowNumber: true,
  rawData: true,
  resolvedData: true,
  status: true,
  errorMessage: true,
  executionNotes: true,
  createdEntityId: true,
  createdAt: true,
} as const;

// ---------------------------------------------------------------------------
// Create batch
// ---------------------------------------------------------------------------

export async function createBatch(input: CreateBatchInput): Promise<BatchSummary> {
  if (input.rows.length === 0) {
    throw new ImportBatchServiceError(
      "Cannot create an import batch with no rows.",
      "EMPTY_BATCH"
    );
  }
  if (input.fileName.trim() === "") {
    throw new ImportBatchServiceError("fileName must not be empty.", "INVALID_INPUT");
  }
  if (input.entityType.trim() === "") {
    throw new ImportBatchServiceError("entityType must not be empty.", "INVALID_INPUT");
  }

  const rowNums = input.rows.map((r) => r.rowNumber);
  if (rowNums.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new ImportBatchServiceError(
      "All row numbers must be positive integers.",
      "INVALID_ROW_NUMBER"
    );
  }
  if (new Set(rowNums).size !== rowNums.length) {
    throw new ImportBatchServiceError(
      "Duplicate row numbers are not allowed.",
      "DUPLICATE_ROW_NUMBER"
    );
  }

  type JsonInput = Parameters<typeof prisma.importRow.create>[0]["data"]["rawData"];

  const batch = await prisma.$transaction(async (tx) => {
    const created = await tx.importBatch.create({
      data: {
        fileName:         input.fileName.trim(),
        entityType:       input.entityType.trim(),
        totalRows:        input.rows.length,
        importedByUserId: input.importedByUserId,
      },
      select: BATCH_SELECT,
    });

    await tx.importRow.createMany({
      data: input.rows.map((r) => ({
        batchId:   created.id,
        rowNumber: r.rowNumber,
        rawData:   r.rawData as unknown as JsonInput,
      })),
    });

    await writeAuditTx(
      {
        userId:     input.importedByUserId,
        action:     "CREATE_IMPORT_BATCH",
        entityType: "import_batch",
        entityId:   created.id,
        newValues:  {
          fileName:   created.fileName,
          entityType: created.entityType,
          totalRows:  created.totalRows,
        },
      },
      tx
    );

    return created;
  });

  return batch as BatchSummary;
}

// ---------------------------------------------------------------------------
// Get batch by ID
// ---------------------------------------------------------------------------

export async function getBatchById(id: string): Promise<BatchDetail> {
  const batch = await prisma.importBatch.findUnique({
    where: { id },
    select: {
      ...BATCH_SELECT,
      rows: {
        select: ROW_SELECT,
        orderBy: { rowNumber: "asc" },
      },
    },
  });

  if (!batch) {
    throw new ImportBatchServiceError(
      `Import batch "${id}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  return {
    ...(batch as unknown as BatchSummary),
    rows: batch.rows as RowDetail[],
  };
}

// ---------------------------------------------------------------------------
// List batches
// ---------------------------------------------------------------------------

export interface ListBatchesInput {
  entityType?: string;
  status?: ImportBatchStatus;
  importedByUserId?: string;
  createdAfter?: Date;
  createdBefore?: Date;
  page?: number;
  pageSize?: number;
}

export async function listBatches(
  input: ListBatchesInput
): Promise<PaginationResult<BatchSummary>> {
  const page     = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT));

  const where = {
    ...(input.entityType       ? { entityType: input.entityType }             : {}),
    ...(input.status           ? { status: input.status }                     : {}),
    ...(input.importedByUserId ? { importedByUserId: input.importedByUserId } : {}),
    ...((input.createdAfter || input.createdBefore) ? {
      createdAt: {
        ...(input.createdAfter  ? { gte: input.createdAfter  } : {}),
        ...(input.createdBefore ? { lte: input.createdBefore } : {}),
      },
    } : {}),
  };

  const [items, total] = await prisma.$transaction([
    prisma.importBatch.findMany({
      where,
      select:  BATCH_SELECT,
      orderBy: { createdAt: "desc" },
      skip:    (page - 1) * pageSize,
      take:    pageSize,
    }),
    prisma.importBatch.count({ where }),
  ]);

  return buildPaginationResult(items as BatchSummary[], total, page, pageSize);
}

// ---------------------------------------------------------------------------
// Batch status transition
// ---------------------------------------------------------------------------

export interface TransitionBatchInput {
  batchId:      string;
  newStatus:    ImportBatchStatus;
  completedAt?: Date;
}

export async function transitionBatchStatus(
  input: TransitionBatchInput
): Promise<BatchSummary> {
  const isTerminal =
    input.newStatus === "COMPLETED" ||
    input.newStatus === "COMPLETED_WITH_ERRORS" ||
    input.newStatus === "FAILED";

  const updated = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{
      id: string;
      status: ImportBatchStatus;
    }>>`
      SELECT "id", "status"
      FROM   "import_batches"
      WHERE  "id" = ${input.batchId}::uuid
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new ImportBatchServiceError(
        `Import batch "${input.batchId}" was not found.`,
        "BATCH_NOT_FOUND"
      );
    }

    const currentStatus = rows[0]!.status;

    if (!isValidBatchTransition(currentStatus, input.newStatus)) {
      throw new ImportBatchServiceError(
        `Cannot transition batch from ${currentStatus} to ${input.newStatus}.`,
        "INVALID_TRANSITION"
      );
    }

    return tx.importBatch.update({
      where: { id: input.batchId },
      data: {
        status:      input.newStatus,
        completedAt: isTerminal ? (input.completedAt ?? new Date()) : undefined,
      },
      select: BATCH_SELECT,
    });
  });

  return updated as BatchSummary;
}

// ---------------------------------------------------------------------------
// Row status update — owns its own transaction (public API)
// ---------------------------------------------------------------------------

export interface UpdateRowStatusInput {
  rowId:            string;
  newStatus:        ImportRowStatus;
  errorMessage?:    string | null;
  createdEntityId?: string | null;
}

export async function updateRowStatus(
  input: UpdateRowStatusInput
): Promise<RowDetail> {
  const updated = await prisma.$transaction(async (tx) => {
    return _updateRowStatusInner(input, tx);
  });
  return updated;
}

// ---------------------------------------------------------------------------
// Row status update — transaction-aware variant (for use inside outer tx)
// ---------------------------------------------------------------------------

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Update a row's status inside an already-open transaction.
 * Caller is responsible for the outer prisma.$transaction.
 * Locking order: batch FOR UPDATE first, then row FOR UPDATE.
 */
export async function updateRowStatusTx(
  input: UpdateRowStatusInput,
  tx: PrismaTx
): Promise<RowDetail> {
  return _updateRowStatusInner(input, tx);
}

async function _updateRowStatusInner(
  input: UpdateRowStatusInput,
  tx: PrismaTx
): Promise<RowDetail> {
  // 1. Discover batchId without a lock
  const preview = await tx.importRow.findUnique({
    where:  { id: input.rowId },
    select: { id: true, batchId: true },
  });

  if (!preview) {
    throw new ImportBatchServiceError(
      `Import row "${input.rowId}" was not found.`,
      "ROW_NOT_FOUND"
    );
  }

  // 2. Lock batch FOR UPDATE first
  const batchRows = await tx.$queryRaw<Array<{
    id: string;
    status: ImportBatchStatus;
    totalRows: number;
    successfulRows: number;
    failedRows: number;
  }>>`
    SELECT "id", "status", "totalRows", "successfulRows", "failedRows"
    FROM   "import_batches"
    WHERE  "id" = ${preview.batchId}::uuid
    FOR UPDATE
  `;

  if (batchRows.length === 0) {
    throw new ImportBatchServiceError(
      `Parent batch for row "${input.rowId}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  const batch = batchRows[0]!;

  if (TERMINAL_BATCH_STATUSES.has(batch.status)) {
    throw new ImportBatchServiceError(
      `Cannot update row: its parent batch is already in a terminal state (${batch.status}).`,
      "BATCH_TERMINAL"
    );
  }

  // 3. Lock row FOR UPDATE second
  const rowRows = await tx.$queryRaw<Array<{
    id: string;
    batchId: string;
    rowNumber: number;
    status: ImportRowStatus;
    errorMessage: string | null;
    createdEntityId: string | null;
    createdAt: Date;
  }>>`
    SELECT "id", "batchId", "rowNumber", "status", "errorMessage",
           "createdEntityId", "createdAt"
    FROM   "import_rows"
    WHERE  "id" = ${input.rowId}::uuid
    FOR UPDATE
  `;

  if (rowRows.length === 0) {
    throw new ImportBatchServiceError(
      `Import row "${input.rowId}" was not found.`,
      "ROW_NOT_FOUND"
    );
  }

  const existingRow = rowRows[0]!;

  if (TERMINAL_ROW_STATUSES.has(existingRow.status)) {
    throw new ImportBatchServiceError(
      `Cannot update row: it is already in a terminal state (${existingRow.status}).`,
      "ROW_TERMINAL"
    );
  }

  if (existingRow.status === input.newStatus) {
    return existingRow as unknown as RowDetail;
  }

  let successDelta = 0;
  let failedDelta  = 0;
  if (input.newStatus === "SUCCESS") successDelta = 1;
  else if (input.newStatus === "FAILED") failedDelta = 1;
  // SKIPPED: no counter adjustment — SKIPPED rows do not affect successfulRows or failedRows

  const combinedAfter =
    batch.successfulRows + batch.failedRows + successDelta + failedDelta;
  if (combinedAfter > batch.totalRows) {
    throw new ImportBatchServiceError(
      `Counter overflow: successfulRows + failedRows would exceed totalRows ` +
      `(${batch.successfulRows} + ${batch.failedRows} + ${successDelta + failedDelta} > ${batch.totalRows}).`,
      "COUNTER_OVERFLOW"
    );
  }

  const updatedRow = await tx.importRow.update({
    where: { id: input.rowId },
    data: {
      status:          input.newStatus,
      errorMessage:    input.errorMessage    !== undefined ? input.errorMessage    : undefined,
      createdEntityId: input.createdEntityId !== undefined ? input.createdEntityId : undefined,
    },
    select: ROW_SELECT,
  });

  if (successDelta > 0 || failedDelta > 0) {
    await tx.importBatch.update({
      where: { id: preview.batchId },
      data: {
        ...(successDelta > 0 ? { successfulRows: { increment: successDelta } } : {}),
        ...(failedDelta  > 0 ? { failedRows:     { increment: failedDelta  } } : {}),
      },
    });
  }

  return updatedRow as RowDetail;
}

// ---------------------------------------------------------------------------
// Batch counter update
// ---------------------------------------------------------------------------

export interface IncrementBatchCountersInput {
  batchId:    string;
  successful: number;
  failed:     number;
}

/**
 * Increment batch counters by the given amounts.
 *
 * WARNING: Do not double-count rows already processed by updateRowStatus.
 * This function is intended for bulk adjustments only; calling it for rows
 * that were individually updated via updateRowStatus will double-count them.
 */
export async function incrementBatchCounters(
  input: IncrementBatchCountersInput
): Promise<BatchSummary> {
  if (input.successful < 0 || input.failed < 0) {
    throw new ImportBatchServiceError(
      "Counter increments must be non-negative.",
      "INVALID_INPUT"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{
      id: string;
      status: ImportBatchStatus;
      totalRows: number;
      successfulRows: number;
      failedRows: number;
    }>>`
      SELECT "id", "status", "totalRows", "successfulRows", "failedRows"
      FROM   "import_batches"
      WHERE  "id" = ${input.batchId}::uuid
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new ImportBatchServiceError(
        `Import batch "${input.batchId}" was not found.`,
        "BATCH_NOT_FOUND"
      );
    }

    const batch = rows[0]!;
    const combinedAfter =
      batch.successfulRows + batch.failedRows + input.successful + input.failed;
    if (combinedAfter > batch.totalRows) {
      throw new ImportBatchServiceError(
        `Counter overflow: successfulRows + failedRows would exceed totalRows ` +
        `(${batch.successfulRows} + ${batch.failedRows} + ${input.successful + input.failed} > ${batch.totalRows}).`,
        "COUNTER_OVERFLOW"
      );
    }

    return tx.importBatch.update({
      where: { id: input.batchId },
      data: {
        successfulRows: { increment: input.successful },
        failedRows:     { increment: input.failed },
      },
      select: BATCH_SELECT,
    });
  });

  return updated as BatchSummary;
}

// ---------------------------------------------------------------------------
// Reset batch for retry (FAILED → PENDING_RETRY)
// ---------------------------------------------------------------------------

export interface ResetBatchForRetryResult {
  batch: BatchSummary;
  rowsReset: number;
}

/**
 * Transactionally reset a FAILED batch for retry.
 *
 * - Only FAILED batches can be reset.
 * - Enforces MAX_ATTEMPTS limit inside the transaction.
 * - Resets FAILED rows to PENDING; leaves SUCCESS and SKIPPED rows unchanged.
 * - Recalculates successfulRows from actual SUCCESS row count.
 * - Resets failedRows to 0.
 * - Clears leaseToken, leaseExpiresAt, executionError.
 * - Transitions status to PENDING_RETRY.
 */
export async function resetBatchForRetry(
  batchId: string,
  maxAttempts: number
): Promise<ResetBatchForRetryResult> {
  const result = await prisma.$transaction(async (tx) => {
    // Lock batch first
    const batchRows = await tx.$queryRaw<Array<{
      id: string;
      status: ImportBatchStatus;
      executionAttempts: number;
      totalRows: number;
    }>>`
      SELECT "id", "status", "executionAttempts", "totalRows"
      FROM   "import_batches"
      WHERE  "id" = ${batchId}::uuid
      FOR UPDATE
    `;

    if (batchRows.length === 0) {
      throw new ImportBatchServiceError(
        `Import batch "${batchId}" was not found.`,
        "BATCH_NOT_FOUND"
      );
    }

    const batch = batchRows[0]!;

    if (batch.status !== "FAILED") {
      throw new ImportBatchServiceError(
        `Only FAILED batches can be reset for retry. Current status: ${batch.status}.`,
        "INVALID_TRANSITION"
      );
    }

    if (batch.executionAttempts >= maxAttempts) {
      throw new ImportBatchServiceError(
        `Batch has reached the maximum number of execution attempts (${maxAttempts}).`,
        "MAX_ATTEMPTS_REACHED"
      );
    }

    // Reset FAILED rows to PENDING
    const resetResult = await tx.$executeRaw`
      UPDATE "import_rows"
      SET    "status" = 'PENDING'
      WHERE  "batchId" = ${batchId}::uuid
        AND  "status"  = 'FAILED'
    `;

    // Count actual SUCCESS rows for counter correction
    const successCount = await tx.$queryRaw<Array<{ count: string }>>`
      SELECT COUNT(*) as count
      FROM   "import_rows"
      WHERE  "batchId" = ${batchId}::uuid
        AND  "status"  = 'SUCCESS'
    `;
    const successfulRows = Number(successCount[0]!.count);

    const updated = await tx.importBatch.update({
      where: { id: batchId },
      data: {
        status:         "PENDING_RETRY",
        successfulRows,
        failedRows:     0,
        leaseToken:     null,
        leaseExpiresAt: null,
        executionError: null,
        completedAt:    null,
      },
      select: BATCH_SELECT,
    });

    return { batch: updated as BatchSummary, rowsReset: resetResult };
  });

  return result;
}

// ---------------------------------------------------------------------------
// Get batch summary with progress counters (no rows loaded)
// ---------------------------------------------------------------------------

/**
 * Returns batch metadata plus live pending/skipped counts and a progress
 * percentage.  Does NOT load row data — suitable for polling.
 *
 * progressPercent is null for PENDING batches (execution not yet started).
 * For terminal batches it is 100 if all rows resolved, otherwise the actual
 * processed fraction.
 */
export async function getBatchSummary(id: string): Promise<BatchProgress> {
  const batch = await prisma.importBatch.findUnique({
    where: { id },
    select: BATCH_SELECT,
  });

  if (!batch) {
    throw new ImportBatchServiceError(
      `Import batch "${id}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  // Count pending and skipped rows in a single query
  const counts = await prisma.importRow.groupBy({
    by: ["status"],
    where: { batchId: id },
    _count: { id: true },
  });

  const countMap = new Map<string, number>();
  for (const c of counts) countMap.set(c.status, c._count.id);

  const pendingRows = countMap.get("PENDING") ?? 0;
  const skippedRows = countMap.get("SKIPPED") ?? 0;

  const b = batch as unknown as BatchSummary;
  const processedRows = b.successfulRows + b.failedRows + skippedRows;
  const progressPercent =
    b.status === "PENDING" || b.status === "PENDING_RETRY"
      ? null
      : b.totalRows === 0
      ? 100
      : Math.round((processedRows / b.totalRows) * 100);

  return {
    ...b,
    pendingRows,
    skippedRows,
    progressPercent,
  };
}

// ---------------------------------------------------------------------------
// List rows for a batch (paginated, filterable)
// ---------------------------------------------------------------------------

export interface ListBatchRowsInput {
  batchId: string;
  status?: ImportRowStatus;
  page?: number;
  pageSize?: number;
}

export async function listBatchRows(
  input: ListBatchRowsInput
): Promise<PaginationResult<RowDetail>> {
  const page     = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT));

  // Verify batch exists
  const batchExists = await prisma.importBatch.findUnique({
    where: { id: input.batchId },
    select: { id: true },
  });
  if (!batchExists) {
    throw new ImportBatchServiceError(
      `Import batch "${input.batchId}" was not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  const where = {
    batchId: input.batchId,
    ...(input.status ? { status: input.status } : {}),
  };

  const [items, total] = await prisma.$transaction([
    prisma.importRow.findMany({
      where,
      select:  ROW_SELECT,
      orderBy: { rowNumber: "asc" },
      skip:    (page - 1) * pageSize,
      take:    pageSize,
    }),
    prisma.importRow.count({ where }),
  ]);

  return buildPaginationResult(items as RowDetail[], total, page, pageSize);
}

// ---------------------------------------------------------------------------
// Get single row by ID
// ---------------------------------------------------------------------------

export async function getBatchRowById(rowId: string): Promise<RowDetail> {
  const row = await prisma.importRow.findUnique({
    where:  { id: rowId },
    select: ROW_SELECT,
  });

  if (!row) {
    throw new ImportBatchServiceError(
      `Import row "${rowId}" was not found.`,
      "ROW_NOT_FOUND"
    );
  }

  return row as RowDetail;
}
