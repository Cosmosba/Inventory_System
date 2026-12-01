/**
 * Import Batch Service — Stage 5.7.2 (corrected)
 *
 * Manages ImportBatch and ImportRow records.
 *
 * Responsibilities
 * ----------------
 *   - Create a batch + rows atomically from a parsed workbook upload.
 *   - Retrieve individual batches and their rows.
 *   - List batches (paginated).
 *   - Transition batch status with valid-transition enforcement.
 *   - Update individual row status (used by execution substages).
 *
 * This service does NOT:
 *   - Create business records (assets, employees, etc.).
 *   - Accept raw Excel buffers — the caller must supply already-parsed row data.
 *
 * Status lifecycle
 * ----------------
 *   PENDING → IN_PROGRESS             (execution begins)
 *   IN_PROGRESS → COMPLETED           (all rows succeeded)
 *   IN_PROGRESS → COMPLETED_WITH_ERRORS (some rows failed or skipped)
 *   IN_PROGRESS → FAILED              (fatal error aborted processing)
 *
 * Any other batch transition is rejected with INVALID_TRANSITION.
 *
 * Row status terminal states: SUCCESS, FAILED, SKIPPED.
 * A row that is already in a terminal state cannot be transitioned again.
 * A row whose parent batch is in a terminal state cannot be transitioned.
 *
 * Concurrency strategy
 * --------------------
 * updateRowStatus:
 *   Locks the import_batch row FOR UPDATE first, then the import_row row
 *   FOR UPDATE second (consistent ordering prevents deadlocks).  After
 *   acquiring both locks the function re-reads both statuses under the lock
 *   before applying any changes.  Counter increments are applied within the
 *   same transaction as the row-status update, so a row can never be counted
 *   without its status being committed, and can never be counted twice.
 *
 * transitionBatchStatus:
 *   Locks the import_batch row FOR UPDATE and re-reads its status under the
 *   lock before validating the transition and applying the update.  This
 *   eliminates the read-then-write race condition present in the original
 *   read-validate-update sequence.
 *
 * Locking order: batch before row (mirrors existing asset-before-assignment
 * and asset-before-maintenance conventions in this codebase).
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

/**
 * Allowed batch-status transitions.
 * Key = current status, Value = set of statuses reachable from it.
 */
const VALID_BATCH_TRANSITIONS: Record<ImportBatchStatus, ReadonlySet<ImportBatchStatus>> = {
  PENDING:               new Set<ImportBatchStatus>(["IN_PROGRESS"]),
  IN_PROGRESS:           new Set<ImportBatchStatus>(["COMPLETED", "COMPLETED_WITH_ERRORS", "FAILED"]),
  COMPLETED:             new Set<ImportBatchStatus>([]),
  COMPLETED_WITH_ERRORS: new Set<ImportBatchStatus>([]),
  FAILED:                new Set<ImportBatchStatus>([]),
};

/** Terminal batch statuses — a batch in one of these states is immutable. */
const TERMINAL_BATCH_STATUSES: ReadonlySet<ImportBatchStatus> = new Set([
  "COMPLETED",
  "COMPLETED_WITH_ERRORS",
  "FAILED",
]);

/** Terminal row statuses — a row in one of these states cannot be transitioned. */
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

/** One parsed row as the caller supplies it. */
export interface RawRowInput {
  /** 1-based spreadsheet row number (row 1 is headers, so first data row = 2). */
  rowNumber: number;
  /** Original cell data, keyed by column header. */
  rawData: Record<string, unknown>;
}

/** Parameters for creating a new import batch. */
export interface CreateBatchInput {
  /** Original filename from the upload (sanitised by the caller). */
  fileName: string;
  /** Import category (maps to ImportBatch.entityType). */
  entityType: string;
  /** Parsed row data to store. The array may not be empty. */
  rows: RawRowInput[];
  /** ID of the user who initiated the import. */
  importedByUserId: string;
}

/** Lightweight batch record returned from list / create. */
export interface BatchSummary {
  id: string;
  fileName: string;
  entityType: string;
  totalRows: number;
  successfulRows: number;
  failedRows: number;
  status: ImportBatchStatus;
  importedByUserId: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

/** Full batch detail including its rows. */
export interface BatchDetail extends BatchSummary {
  rows: RowDetail[];
}

/** Individual row record. */
export interface RowDetail {
  id: string;
  batchId: string;
  rowNumber: number;
  rawData: unknown;
  status: ImportRowStatus;
  errorMessage: string | null;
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
} as const;

const ROW_SELECT = {
  id: true,
  batchId: true,
  rowNumber: true,
  rawData: true,
  status: true,
  errorMessage: true,
  createdEntityId: true,
  createdAt: true,
} as const;

// ---------------------------------------------------------------------------
// Create batch
// ---------------------------------------------------------------------------

/**
 * Create an ImportBatch and all its ImportRows in a single transaction.
 *
 * The batch starts in PENDING status.  Rows start in PENDING.
 * An audit log entry is written inside the same transaction.
 * Returns the created batch summary.
 */
export async function createBatch(input: CreateBatchInput): Promise<BatchSummary> {
  if (input.rows.length === 0) {
    throw new ImportBatchServiceError(
      "Cannot create an import batch with no rows.",
      "EMPTY_BATCH"
    );
  }

  if (input.fileName.trim() === "") {
    throw new ImportBatchServiceError(
      "fileName must not be empty.",
      "INVALID_INPUT"
    );
  }

  if (input.entityType.trim() === "") {
    throw new ImportBatchServiceError(
      "entityType must not be empty.",
      "INVALID_INPUT"
    );
  }

  // Validate row numbers: must be positive integers, all unique.
  const rowNums = input.rows.map((r) => r.rowNumber);
  if (rowNums.some((n) => !Number.isInteger(n) || n < 1)) {
    throw new ImportBatchServiceError(
      "All row numbers must be positive integers.",
      "INVALID_ROW_NUMBER"
    );
  }
  const unique = new Set(rowNums);
  if (unique.size !== rowNums.length) {
    throw new ImportBatchServiceError(
      "Duplicate row numbers are not allowed.",
      "DUPLICATE_ROW_NUMBER"
    );
  }

  // Prisma 7 requires a cast for JSON fields (plain objects → JsonInput).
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

    // Bulk-create rows.
    await tx.importRow.createMany({
      data: input.rows.map((r) => ({
        batchId:   created.id,
        rowNumber: r.rowNumber,
        rawData:   r.rawData as unknown as JsonInput,
      })),
    });

    // Audit record — same pattern as every other service in this codebase.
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

  return batch;
}

// ---------------------------------------------------------------------------
// Get batch by ID
// ---------------------------------------------------------------------------

/**
 * Retrieve a single batch including all its rows, ordered by rowNumber.
 * Throws BATCH_NOT_FOUND if the ID does not exist.
 */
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
    ...batch,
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
  page?: number;
  pageSize?: number;
}

/**
 * Paginated list of batches, ordered newest-first.
 */
export async function listBatches(
  input: ListBatchesInput
): Promise<PaginationResult<BatchSummary>> {
  const page     = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(PAGE_SIZE_MAX, Math.max(1, input.pageSize ?? PAGE_SIZE_DEFAULT));

  const where = {
    ...(input.entityType       ? { entityType: input.entityType }             : {}),
    ...(input.status           ? { status: input.status }                     : {}),
    ...(input.importedByUserId ? { importedByUserId: input.importedByUserId } : {}),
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
// Batch status transition — concurrency-safe
// ---------------------------------------------------------------------------

export interface TransitionBatchInput {
  batchId:     string;
  newStatus:   ImportBatchStatus;
  /** Set completedAt when transitioning to a terminal status. */
  completedAt?: Date;
}

/**
 * Transition a batch to a new status.
 *
 * Uses SELECT … FOR UPDATE to lock the batch row before reading its current
 * status.  This prevents two concurrent callers from both reading the same
 * "current" status and both passing the transition check.
 *
 * Throws BATCH_NOT_FOUND or INVALID_TRANSITION on error.
 */
export async function transitionBatchStatus(
  input: TransitionBatchInput
): Promise<BatchSummary> {
  const isTerminal =
    input.newStatus === "COMPLETED" ||
    input.newStatus === "COMPLETED_WITH_ERRORS" ||
    input.newStatus === "FAILED";

  const updated = await prisma.$transaction(async (tx) => {
    // Lock the batch row to serialise concurrent transition attempts.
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
        completedAt: isTerminal
          ? (input.completedAt ?? new Date())
          : undefined,
      },
      select: BATCH_SELECT,
    });
  });

  return updated;
}

// ---------------------------------------------------------------------------
// Row status update — atomic with batch counters, concurrency-safe
// ---------------------------------------------------------------------------

export interface UpdateRowStatusInput {
  rowId:            string;
  newStatus:        ImportRowStatus;
  errorMessage?:    string | null;
  createdEntityId?: string | null;
}

/**
 * Update a single row's status, enforce terminal guards, and adjust the
 * parent batch counters — all within a single transaction.
 *
 * Locking order: batch first, then row (matches the codebase convention of
 * locking the "parent" resource before its "child").
 *
 * Guards enforced:
 *   1. The parent batch must not be in a terminal state.
 *   2. The row must not already be in a terminal state.
 *   3. If the row is already in the requested status (idempotent retry),
 *      the function succeeds without incrementing counters again.
 *
 * Counter adjustments:
 *   - PENDING → SUCCESS:  successfulRows +1
 *   - PENDING → FAILED:   failedRows +1
 *   - PENDING → SKIPPED:  no counter change (skipped rows are not failures,
 *     but they are also not successes — callers check remainingRows separately)
 *
 * Returns the updated row.
 * Throws ROW_NOT_FOUND, BATCH_TERMINAL, or ROW_TERMINAL on error.
 */
export async function updateRowStatus(
  input: UpdateRowStatusInput
): Promise<RowDetail> {
  const updated = await prisma.$transaction(async (tx) => {
    // 1. Read the row first (without a lock) to discover batchId.
    //    We need batchId to lock the batch before the row.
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

    // 2. Lock batch FOR UPDATE first (parent before child — consistent ordering).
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
      // Should never happen (FK cascade), but guard defensively.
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

    // 3. Lock row FOR UPDATE second (child after parent).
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

    // Row should still exist (FK won't delete it while we hold the batch lock).
    if (rowRows.length === 0) {
      throw new ImportBatchServiceError(
        `Import row "${input.rowId}" was not found.`,
        "ROW_NOT_FOUND"
      );
    }

    const existingRow = rowRows[0]!;

    // 4. Guard: row already terminal → reject.
    if (TERMINAL_ROW_STATUSES.has(existingRow.status)) {
      throw new ImportBatchServiceError(
        `Cannot update row: it is already in a terminal state (${existingRow.status}).`,
        "ROW_TERMINAL"
      );
    }

    // 5. Idempotency: if already in the requested (non-terminal) status,
    //    return as-is without touching the DB further.
    if (existingRow.status === input.newStatus) {
      return existingRow as unknown as RowDetail;
    }

    // 6. Determine counter delta based on the transition.
    //    Only transitions into terminal states affect counters.
    let successDelta = 0;
    let failedDelta  = 0;

    if (input.newStatus === "SUCCESS") {
      successDelta = 1;
    } else if (input.newStatus === "FAILED") {
      failedDelta = 1;
    }
    // SKIPPED: no counter adjustment.

    // 7. Guard: combined counters must not exceed totalRows.
    //    Invariant: successfulRows + failedRows + delta ≤ totalRows.
    //    We check the combined total, not just the individual counter, so
    //    that a batch with 3 successful rows and 2 failed rows out of 5
    //    total cannot absorb another success even though successfulRows(3) < totalRows(5).
    const combinedAfter =
      batch.successfulRows + batch.failedRows + successDelta + failedDelta;
    if (combinedAfter > batch.totalRows) {
      throw new ImportBatchServiceError(
        `Counter overflow: successfulRows + failedRows would exceed totalRows ` +
        `(${batch.successfulRows} + ${batch.failedRows} + ${successDelta + failedDelta} > ${batch.totalRows}).`,
        "COUNTER_OVERFLOW"
      );
    }

    // 8. Update the row status (and optional fields) atomically.
    const updatedRow = await tx.importRow.update({
      where: { id: input.rowId },
      data: {
        status:          input.newStatus,
        errorMessage:    input.errorMessage    !== undefined ? input.errorMessage    : undefined,
        createdEntityId: input.createdEntityId !== undefined ? input.createdEntityId : undefined,
      },
      select: ROW_SELECT,
    });

    // 9. Adjust batch counters within the same transaction.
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
  });

  return updated;
}

// ---------------------------------------------------------------------------
// Batch counter update
// ---------------------------------------------------------------------------

export interface IncrementBatchCountersInput {
  batchId:    string;
  successful: number;   // non-negative integer
  failed:     number;   // non-negative integer
}

/**
 * Atomically increment successfulRows / failedRows on a batch.
 *
 * This function is provided for bulk operations (e.g. a chunk of rows
 * processed atomically outside the per-row updateRowStatus path).  Callers
 * are responsible for ensuring the increments correspond to actual committed
 * row-status changes.
 *
 * IMPORTANT: Do not call this function for rows that were already processed
 * by updateRowStatus — that would double-count them.  For the standard
 * per-row execution path, use updateRowStatus exclusively, which handles
 * the counter increment atomically with the row status change.
 *
 * The combined invariant successfulRows + failedRows ≤ totalRows is enforced
 * transactionally under a FOR UPDATE lock on the batch row.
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
    // Lock the batch row to serialise concurrent counter updates.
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

    // Guard: combined counters must not exceed totalRows.
    //    Invariant: successfulRows + failedRows + (successful + failed) ≤ totalRows.
    //    Checking individual counters is insufficient — a batch that is half
    //    successful and half failed must not accept further increments.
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

  return updated;
}
