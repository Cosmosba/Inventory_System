/**
 * Import Execution Service — Stage 5.7.4
 *
 * Implements reliable synchronous execution of validated import batches.
 *
 * Key design points:
 *   - Database-backed lease with clock_timestamp() for expiry checks.
 *   - Atomic per-row transaction: entity + audit + row status + counter.
 *   - Ambiguous COMMIT recovery via separate recovery pool + lock-then-inspect.
 *   - FAILED→PENDING_RETRY retry with attempt-limit enforcement.
 *   - Lease-aware finalization with counter correction from actual row counts.
 *   - Synchronous execution; max 1000 rows enforced at upload time.
 */

import prisma from "../config/database.js";
import { getRecoveryPool } from "../config/recoveryPool.js";
import { updateRowStatusTx } from "./importBatchService.js";
import { classifyImportError } from "../utils/prismaErrorUtils.js";
import { createDepartmentCore }    from "./departmentService.js";
import { createLocationCore }      from "./locationService.js";
import { createAssetCategoryCore } from "./assetCategoryService.js";
import { createVendorCore }        from "./vendorService.js";
import { createEmployeeCore }      from "./employeeService.js";
import { createAssetCore, isAssetTagUniqueViolation } from "./assetService.js";
import { createStockItemCore } from "./stockService.js";
import { generateAssetTag } from "./assetTagService.js";
import {
  normalizeHeader,
  parseAssetTag,
  assetTagPreservationProblem,
  MAX_IMPORTED_ASSET_TAG_SEQUENCE,
  type ParsedAssetTag,
} from "./importValidationService.js";
import { EmployeeStatus } from "../../generated/prisma/enums.js";
import type { ImportBatchStatus, ImportRowStatus } from "../../generated/prisma/enums.js";
import type { ImportCategory } from "./importTemplateService.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_ATTEMPTS      = 3;
const LEASE_DURATION_MS = 5 * 60 * 1000;          // 5 minutes
const RENEWAL_ROWS      = 30;                       // renew every N rows
const RENEWAL_SECS      = 60;                       // renew every N seconds
const ROW_RETRY_LIMIT   = 3;                        // retries per row for serialization/deadlock

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class ImportExecutionError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "ImportExecutionError";
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExecutionOutcome =
  | { status: "COMPLETED" }
  | { status: "COMPLETED_WITH_ERRORS" }
  | { status: "FAILED"; confirmed: true;  errorMessage: string }
  | { status: "FAILED"; confirmed: false; errorMessage: string };

interface LeaseAcquisitionResult {
  leaseToken: string;
  isRecovery: boolean;
  previousStatus: ImportBatchStatus;
}

interface BatchRowRecord {
  id: string;
  rowNumber: number;
  status: ImportRowStatus;
  rawData: unknown;
  resolvedData: unknown;
}

// ---------------------------------------------------------------------------
// Data extraction helpers
// ---------------------------------------------------------------------------

/**
 * Read a value by its exact key. Only for internal keys that this service
 * itself injects (e.g. "_assetTag") — never for
 * uploaded columns, which must go through strByHeader.
 */
function str(data: Record<string, unknown>, key: string): string {
  const v = data[key];
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

/**
 * Read an uploaded column by its template header, matching the uploaded
 * column exactly as validation does (normalizeHeader: trim, strip trailing
 * "*", case-insensitive). Validation and execution therefore always agree on
 * which column holds a field: a column that validation accepted can never be
 * read as blank here (F-4). Workbooks from older templates (e.g. "Employee
 * Number *") and current ones ("Employee Number") are read identically.
 *
 * Validation rejects HEADER_COLLISION, so a validated batch has at most one
 * matching column; more than one is treated as an error, never guessed.
 */
function strByHeader(data: Record<string, unknown>, templateHeader: string): string {
  const target = normalizeHeader(templateHeader);
  const keys = Object.keys(data).filter((k) => !k.startsWith("_") && normalizeHeader(k) === target);
  if (keys.length > 1) {
    throw new ImportExecutionError(
      `More than one column matches "${templateHeader}". Validate the batch before executing.`,
      "AMBIGUOUS_COLUMN"
    );
  }
  return keys.length === 0 ? "" : str(data, keys[0]!);
}

/**
 * Every uploaded (non-FK) column that execution reads, per category, keyed by
 * entity field. Each header must normalise to a validation field definition
 * of the same category — enforced by tests — so the two stages cannot drift.
 * FK columns (Category / Department / Location / Manager names) are NOT read
 * here: their UUIDs come exclusively from resolvedData.
 */
export const IMPORT_EXECUTION_COLUMNS = {
  serialized_assets: {
    name:               "Asset Name *",
    condition:          "Condition *",
    serialNumber:       "Manufacturer Serial Number",
    manufacturer:       "Manufacturer",
    model:              "Model",
    purchaseDate:       "Purchase Date",
    purchaseCost:       "Purchase Cost",
    warrantyExpiryDate: "Warranty Expiry Date",
    notes:              "Notes",
    assetTag:           "Asset Tag", // supplied tag — see planAssetTag (F-6)
  },
  departments: {
    name:                  "Department Name *",
    code:                  "Department Code *",
    managerEmployeeNumber: "Manager Employee Number", // presence check only
  },
  locations: {
    name:     "Location Name *",
    building: "Building",
    room:     "Room",
  },
  asset_categories: {
    name:         "Category Name *",
    isSerialized: "Is Serialized *",
    tagPrefix:    "Tag Prefix",
    description:  "Description",
  },
  vendors: {
    name:        "Vendor Name *",
    contactName: "Contact Name",
    email:       "Email",
    phone:       "Phone",
    address:     "Address",
  },
  employees: {
    employeeNumber: "Employee Number",
    firstName:      "First Name *",
    lastName:       "Last Name *",
    email:          "Email *",
    phone:          "Phone",
    jobTitle:       "Job Title",
    status:         "Status", // blank → ACTIVE (F-7)
  },
  stock_items: {
    name:            "Item Name *",
    sku:             "SKU *",
    unit:            "Unit",
    minimumQuantity: "Minimum Quantity",
    openingQuantity: "Opening Quantity",
    notes:           "Notes",
  },
} as const satisfies Record<ImportCategory, Record<string, string>>;

/** Returns a reader for one category's uploaded columns, keyed by field. */
function columnReader<C extends ImportCategory>(category: C, rawData: Record<string, unknown>) {
  const cols = IMPORT_EXECUTION_COLUMNS[category] as Record<string, string>;
  return (field: keyof (typeof IMPORT_EXECUTION_COLUMNS)[C] & string): string =>
    strByHeader(rawData, cols[field]!);
}

/**
 * Read a validated FK UUID exclusively from resolvedData.
 *
 * resolvedData is written by the validation service after Phase 3 FK
 * resolution and contains only database UUIDs — never human-readable values.
 *
 * This function does NOT fall back to rawData.  A missing or null resolved
 * reference means the FK was not resolved (field omitted, unresolved, or
 * the row had validation errors).  Callers must treat an empty return as
 * "no relationship" for optional FKs, or abort for required FKs.
 *
 * rawData must never be used as a source of FK UUIDs.
 */
function fk(
  resolvedData: Record<string, unknown> | null,
  key: string
): string | null {
  if (resolvedData === null || resolvedData === undefined) return null;
  const v = resolvedData[key];
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s !== "" ? s : null;
}

// ---------------------------------------------------------------------------
// Supplied asset tags (F-6)
// ---------------------------------------------------------------------------

export type AssetTagReplacementReason =
  | "INVALID_FORMAT"              // not a {PREFIX}-{YEAR}-{SEQ} tag at all
  | "SEQUENCE_TOO_LARGE"          // sequence above 999,999 (owner decision 2026-12-15)
  | "FUTURE_YEAR"                 // year after the current year (owner decision 2026-12-15)
  | "PREFIX_MISMATCH"             // prefix is not the category's tag prefix
  | "CONFLICT_EXISTING_ASSET"     // already used by an asset (incl. one created after validation)
  | "DUPLICATE_IN_IMPORT"         // same tag on more than one row of this import
  | "NOT_CONFIRMED_BY_VALIDATION"; // batch validated before tag preservation existed, or decision mismatch

/** Stored in import_rows.executionNotes.assetTag for every row that supplied a tag. */
export interface AssetTagExecutionNote {
  /** The value exactly as uploaded (trimmed). rawData also keeps it verbatim. */
  supplied: string;
  /** The tag the created asset actually received. */
  assigned: string;
  /** Standard form of the supplied tag (e.g. "LAP-2026-1" → "LAP-2026-0001"); null if it is not a tag. */
  normalised: string | null;
  outcome: "PRESERVED" | "REPLACED";
  reason: AssetTagReplacementReason | null;
  message: string;
}

export interface ImportRowExecutionNotes {
  assetTag?: AssetTagExecutionNote;
}

export interface AssetTagPlan {
  /** Uploaded value (trimmed), or null when the column is absent or blank. */
  supplied: string | null;
  /** Set when the supplied tag should be preserved (subject to in-transaction re-checks). */
  preserve: ParsedAssetTag | null;
  /** Set when a supplied tag will be replaced by a generated one. */
  replacementReason: AssetTagReplacementReason | null;
}

/**
 * Decide, before the row transaction, whether a supplied tag is a candidate
 * for preservation. Pure except for one read-only existence lookup that is
 * used only to word the replacement reason.
 *
 * A tag is preserved only when validation confirmed it
 * (resolvedData.preservedAssetTag equals the normalised supplied tag) AND it
 * still passes the format and prefix checks here. Uniqueness and the counter
 * are then re-checked under lock inside the transaction (see
 * reservePreservedTagTx), so no decision taken here can produce a duplicate.
 */
export async function planAssetTag(
  rawData: Record<string, unknown>,
  resolvedData: Record<string, unknown> | null,
  categoryPrefix: string | null
): Promise<AssetTagPlan> {
  const supplied = columnReader("serialized_assets", rawData)("assetTag");
  if (supplied === "") return { supplied: null, preserve: null, replacementReason: null };

  const replace = (reason: AssetTagReplacementReason): AssetTagPlan =>
    ({ supplied, preserve: null, replacementReason: reason });

  const parsed = parseAssetTag(supplied); // canonical form — all checks below use it
  if (!parsed) return replace("INVALID_FORMAT");
  // Re-checked here (current year computed now), not only trusted from validation.
  const problem = assetTagPreservationProblem(parsed);
  if (problem) return replace(problem);
  if (!categoryPrefix || parsed.prefix !== categoryPrefix.toUpperCase()) return replace("PREFIX_MISMATCH");

  const hasDecision = resolvedData !== null && Object.prototype.hasOwnProperty.call(resolvedData, "preservedAssetTag");
  const decision = hasDecision ? resolvedData!["preservedAssetTag"] : undefined;

  if (decision === parsed.raw) return { supplied, preserve: parsed, replacementReason: null };
  if (!hasDecision || (decision !== null && decision !== undefined)) return replace("NOT_CONFIRMED_BY_VALIDATION");

  // Validation decided to replace a well-formed, correctly prefixed tag: the
  // only remaining causes are an existing asset or a duplicate in the workbook.
  const existing = await prisma.asset.findUnique({ where: { assetTag: parsed.raw }, select: { id: true } });
  return replace(existing ? "CONFLICT_EXISTING_ASSET" : "DUPLICATE_IN_IMPORT");
}

function assetTagNote(plan: AssetTagPlan, assigned: string, categoryPrefix: string | null): AssetTagExecutionNote | null {
  if (plan.supplied === null) return null;
  const s = plan.supplied;
  const parsed = parseAssetTag(s);
  const normalised = parsed?.raw ?? null;
  const asNormalised = parsed?.normalised ? ` (standard format "${parsed.raw}")` : "";
  if (plan.replacementReason === null) {
    return { supplied: s, assigned, normalised, outcome: "PRESERVED", reason: null,
      message: parsed?.normalised
        ? `Supplied asset tag "${s}" was normalised to the standard format and preserved as "${assigned}".`
        : `Supplied asset tag "${s}" was preserved as "${assigned}".` };
  }
  const why: Record<AssetTagReplacementReason, string> = {
    INVALID_FORMAT:
      "is not in the accepted format ({PREFIX}-{YEAR}-{SEQ}, e.g. LAP-2026-0001)",
    SEQUENCE_TOO_LARGE:
      `has a sequence number above the maximum of ${MAX_IMPORTED_ASSET_TAG_SEQUENCE.toLocaleString("en-US")} for imported tags`,
    FUTURE_YEAR:
      `is dated ${parsed?.year ?? "?"}, which is after the current year (${new Date().getFullYear()})`,
    PREFIX_MISMATCH:
      `does not use the category's tag prefix${categoryPrefix ? ` "${categoryPrefix}"` : ""}`,
    CONFLICT_EXISTING_ASSET:
      "is already used by another asset",
    DUPLICATE_IN_IMPORT:
      "appears on more than one row of this import, so none of those rows kept it",
    NOT_CONFIRMED_BY_VALIDATION:
      "was not confirmed for preservation by validation (re-validate the batch before executing to preserve supplied tags)",
  };
  return { supplied: s, assigned, normalised, outcome: "REPLACED", reason: plan.replacementReason,
    message: `Supplied asset tag "${s}"${asNormalised} ${why[plan.replacementReason]}. It was replaced with "${assigned}".` };
}

/**
 * Inside the row transaction: lock the (category, year) sequence counter,
 * advance it to the preserved sequence if that is higher (GREATEST — never
 * backwards), then confirm the tag is still unused.
 *
 * Concurrency: every preserving transaction for the same category/year takes
 * the same counter-row lock (INSERT … ON CONFLICT DO UPDATE locks the row) and
 * holds it until commit, so the existence check that follows sees any
 * competing import's committed asset. A tag taken by any other path is still
 * stopped by the assets.assetTag unique index (P2002), which the caller maps
 * to the same fallback. Rolling back undoes the counter change.
 */
async function reservePreservedTagTx(
  tx: PrismaTx,
  categoryId: string,
  tag: ParsedAssetTag
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "asset_tag_sequences"
      ("id", "assetCategoryId", "year", "lastSequence", "createdAt", "updatedAt")
    VALUES
      (gen_random_uuid(), ${categoryId}::uuid, ${tag.year}::smallint, ${tag.seq}, NOW(), NOW())
    ON CONFLICT ("assetCategoryId", "year")
    DO UPDATE SET
      "lastSequence" = GREATEST("asset_tag_sequences"."lastSequence", EXCLUDED."lastSequence"),
      "updatedAt"    = CASE
                         WHEN EXCLUDED."lastSequence" > "asset_tag_sequences"."lastSequence" THEN NOW()
                         ELSE "asset_tag_sequences"."updatedAt"
                       END
  `;
  const taken = await tx.$queryRaw<Array<{ one: number }>>`
    SELECT 1 AS one FROM "assets" WHERE "assetTag" = ${tag.raw} LIMIT 1
  `;
  if (taken.length > 0) {
    throw new ImportExecutionError(
      `Asset tag "${tag.raw}" is already used by another asset.`,
      "PRESERVED_TAG_TAKEN"
    );
  }
}

// ---------------------------------------------------------------------------
// Lease acquisition
// ---------------------------------------------------------------------------

/**
 * Atomically acquire the execution lease for a batch.
 *
 * Handles three scenarios in one SQL statement:
 *   1. PENDING / PENDING_RETRY — fresh execution: increment executionAttempts,
 *      enforce MAX_ATTEMPTS, set new lease.
 *   2. IN_PROGRESS with expired lease — recovery: do NOT increment
 *      executionAttempts, set new lease token.
 *
 * Returns the new lease token, whether this is a recovery, and the
 * pre-acquisition status (captured before the UPDATE changes it to IN_PROGRESS).
 */
async function acquireLease(batchId: string): Promise<LeaseAcquisitionResult> {
  type Row = {
    leaseToken: string;
    previousStatus: ImportBatchStatus;
    isRecovery: boolean;
    blocked: boolean;
  };

  const rows = await prisma.$queryRaw<Row[]>`
    WITH current AS (
      SELECT "id", "status", "executionAttempts", "leaseToken", "leaseExpiresAt"
      FROM   "import_batches"
      WHERE  "id" = ${batchId}::uuid
      FOR UPDATE
    ),
    eligible AS (
      SELECT *,
        CASE
          WHEN "status" IN ('PENDING','PENDING_RETRY') THEN false
          WHEN "status" = 'IN_PROGRESS'
               AND "leaseExpiresAt" IS NOT NULL
               AND "leaseExpiresAt" < clock_timestamp() THEN true
          ELSE NULL
        END AS "isRecovery"
      FROM current
    ),
    updated AS (
      UPDATE "import_batches" b
      SET
        "status"            = 'IN_PROGRESS',
        "leaseToken"        = gen_random_uuid(),
        "leaseExpiresAt"    = clock_timestamp() + (${LEASE_DURATION_MS} || ' milliseconds')::interval,
        "executionAttempts" = CASE
          WHEN e."isRecovery" = false THEN e."executionAttempts" + 1
          ELSE e."executionAttempts"
        END
      FROM eligible e
      WHERE b."id" = e."id"
        AND e."isRecovery" IS NOT NULL
        AND (e."isRecovery" = true OR e."executionAttempts" < ${MAX_ATTEMPTS})
      RETURNING
        b."leaseToken",
        e."status"       AS "previousStatus",
        e."isRecovery"   AS "isRecovery"
    )
    SELECT
      u."leaseToken",
      u."previousStatus",
      u."isRecovery",
      false AS "blocked"
    FROM updated u
    UNION ALL
    SELECT
      NULL::uuid        AS "leaseToken",
      e."status"        AS "previousStatus",
      e."isRecovery"    AS "isRecovery",
      true              AS "blocked"
    FROM eligible e
    WHERE NOT EXISTS (SELECT 1 FROM updated)
  `;

  if (rows.length === 0) {
    throw new ImportExecutionError(
      `Batch "${batchId}" not found.`,
      "BATCH_NOT_FOUND"
    );
  }

  const row = rows[0]!;

  if (row.blocked) {
    const prev = row.previousStatus;
    if (prev === "IN_PROGRESS" && row.isRecovery === false) {
      throw new ImportExecutionError(
        "Batch is already being executed by another process.",
        "ALREADY_IN_PROGRESS"
      );
    }
    if (prev === "IN_PROGRESS" && row.isRecovery === null) {
      throw new ImportExecutionError(
        "Batch is already being executed by another process.",
        "ALREADY_IN_PROGRESS"
      );
    }
    if (prev === "PENDING" || prev === "PENDING_RETRY") {
      throw new ImportExecutionError(
        `Batch has reached the maximum number of execution attempts (${MAX_ATTEMPTS}).`,
        "MAX_ATTEMPTS_REACHED"
      );
    }
    throw new ImportExecutionError(
      `Batch cannot be executed in status "${prev}".`,
      "INVALID_STATUS"
    );
  }

  return {
    leaseToken:     row.leaseToken as string,
    isRecovery:     row.isRecovery as boolean,
    previousStatus: row.previousStatus,
  };
}

// ---------------------------------------------------------------------------
// Lease renewal
// ---------------------------------------------------------------------------

/**
 * Renew the lease if we still own it.
 * Returns true if renewal succeeded (we still own the lease), false if not.
 */
async function renewLease(batchId: string, leaseToken: string): Promise<boolean> {
  const result = await prisma.$executeRaw`
    UPDATE "import_batches"
    SET    "leaseExpiresAt" = clock_timestamp() + (${LEASE_DURATION_MS} || ' milliseconds')::interval
    WHERE  "id"             = ${batchId}::uuid
      AND  "leaseToken"     = ${leaseToken}::uuid
      AND  "leaseExpiresAt" > clock_timestamp()
  `;
  return result > 0;
}

// ---------------------------------------------------------------------------
// Lease-aware finalization
// ---------------------------------------------------------------------------

/**
 * Finalize the batch: verify lease ownership, count actual rows, correct
 * counters, set terminal status, release lease.
 *
 * Rejects finalization if any PENDING rows remain.
 */
async function finalizeAndReleaseLease(
  batchId: string,
  leaseToken: string
): Promise<"COMPLETED" | "COMPLETED_WITH_ERRORS"> {
  type FinalRow = {
    successCount: string;
    failedCount: string;
    skippedCount: string;
    pendingCount: string;
    leaseOwned: boolean;
  };

  const result = await prisma.$transaction(async (tx) => {
    // Lock batch
    const batchRows = await tx.$queryRaw<Array<{
      id: string;
      leaseToken: string | null;
      leaseExpiresAt: Date | null;
    }>>`
      SELECT "id", "leaseToken", "leaseExpiresAt"
      FROM   "import_batches"
      WHERE  "id" = ${batchId}::uuid
      FOR UPDATE
    `;

    if (batchRows.length === 0) {
      throw new ImportExecutionError(`Batch "${batchId}" not found.`, "BATCH_NOT_FOUND");
    }

    const batch = batchRows[0]!;
    const leaseOwned =
      batch.leaseToken === leaseToken &&
      batch.leaseExpiresAt !== null;
    // Note: we use JS Date comparison here; clock_timestamp() check is in SQL below

    if (!leaseOwned) {
      throw new ImportExecutionError(
        "Lease no longer owned — cannot finalize.",
        "LEASE_LOST"
      );
    }

    // Verify lease not expired using clock_timestamp()
    const expiryCheck = await tx.$queryRaw<Array<{ valid: boolean }>>`
      SELECT ("leaseExpiresAt" > clock_timestamp()) AS valid
      FROM   "import_batches"
      WHERE  "id" = ${batchId}::uuid
    `;
    if (!expiryCheck[0]?.valid) {
      throw new ImportExecutionError(
        "Lease has expired — cannot finalize.",
        "LEASE_EXPIRED"
      );
    }

    // Count actual row statuses
    const counts = await tx.$queryRaw<FinalRow[]>`
      SELECT
        COUNT(*) FILTER (WHERE status = 'SUCCESS') ::text AS "successCount",
        COUNT(*) FILTER (WHERE status = 'FAILED')  ::text AS "failedCount",
        COUNT(*) FILTER (WHERE status = 'SKIPPED') ::text AS "skippedCount",
        COUNT(*) FILTER (WHERE status = 'PENDING') ::text AS "pendingCount"
      FROM "import_rows"
      WHERE "batchId" = ${batchId}::uuid
    `;

    const c = counts[0]!;
    const successCount = Number(c.successCount);
    const failedCount  = Number(c.failedCount);
    const skippedCount = Number(c.skippedCount);
    const pendingCount = Number(c.pendingCount);

    if (pendingCount > 0) {
      throw new ImportExecutionError(
        `Cannot finalize: ${pendingCount} row(s) are still PENDING.`,
        "PENDING_ROWS_REMAIN"
      );
    }

    const finalStatus: ImportBatchStatus =
      failedCount > 0 || skippedCount > 0
        ? "COMPLETED_WITH_ERRORS"
        : "COMPLETED";

    await tx.importBatch.update({
      where: { id: batchId },
      data: {
        status:         finalStatus,
        successfulRows: successCount,
        failedRows:     failedCount,
        completedAt:    new Date(),
        leaseToken:     null,
        leaseExpiresAt: null,
      },
    });

    return finalStatus as "COMPLETED" | "COMPLETED_WITH_ERRORS";
  });

  return result;
}

// ---------------------------------------------------------------------------
// Abort batch
// ---------------------------------------------------------------------------

/**
 * Mark the batch as FAILED and release the lease.
 * Only writes if we still own the lease (stale executor protection).
 * Returns true if the abort was written, false if lease was already lost.
 */
export async function abortBatch(
  batchId: string,
  leaseToken: string,
  errorMessage: string
): Promise<boolean> {
  const updated = await prisma.$executeRaw`
    UPDATE "import_batches"
    SET
      "status"         = 'FAILED',
      "completedAt"    = NOW(),
      "leaseToken"     = NULL,
      "leaseExpiresAt" = NULL,
      "executionError" = ${errorMessage}
    WHERE "id"           = ${batchId}::uuid
      AND "leaseToken"   = ${leaseToken}::uuid
      AND "leaseExpiresAt" > clock_timestamp()
  `;
  return updated > 0;
}

// ---------------------------------------------------------------------------
// Ambiguous COMMIT recovery
// ---------------------------------------------------------------------------

/**
 * After a connection error whose phase is ambiguous (COMMIT may or may not
 * have been sent), inspect the durable row status using the recovery pool.
 *
 * Lock order: batch FOR UPDATE, then row FOR UPDATE.
 *
 * Returns:
 *   "SUCCESS"  — original tx committed; do not create entity again.
 *   "PENDING"  — original tx rolled back; safe to retry if lease still valid.
 *   "UNKNOWN"  — recovery pool unavailable, lease mismatch, or the row is in
 *               FAILED or SKIPPED status.  FAILED and SKIPPED are legitimate
 *               recovered row outcomes (e.g. a concurrent executor already
 *               processed the row).  Returning UNKNOWN in those cases is an
 *               intentional safe-abort decision: the current executor stops
 *               rather than risk double-processing or overwriting a valid
 *               terminal state.
 */
export async function recoverAmbiguousCommit(
  batchId: string,
  rowId: string,
  leaseToken: string
): Promise<"SUCCESS" | "PENDING" | "UNKNOWN"> {
  const pool = getRecoveryPool();
  const client = await pool.connect().catch(() => null);
  if (!client) return "UNKNOWN";

  try {
    await client.query("BEGIN");

    // Lock batch first (establishes ordering, serializes with original tx)
    await client.query(
      `SELECT id FROM import_batches WHERE id = $1::uuid FOR UPDATE`,
      [batchId]
    );

    // Lock row second
    const rowRes = await client.query<{ status: string; leaseToken: string | null }>(
      `SELECT ir.status, ib."leaseToken"
       FROM   import_rows ir
       JOIN   import_batches ib ON ib.id = ir."batchId"
       WHERE  ir.id = $1::uuid
       FOR UPDATE OF ir`,
      [rowId]
    );

    await client.query("COMMIT");

    if (rowRes.rows.length === 0) return "UNKNOWN";

    const rowStatus   = rowRes.rows[0]!.status;
    const currentLease = rowRes.rows[0]!.leaseToken;

    // If lease has been taken by someone else, stop
    if (currentLease !== leaseToken) return "UNKNOWN";

    if (rowStatus === "SUCCESS") return "SUCCESS";
    if (rowStatus === "PENDING") return "PENDING";

    // FAILED or SKIPPED — can occur if a concurrent executor won the lease and
    // already processed this row.  Treat as UNKNOWN so the current executor aborts
    // rather than double-processing.
    return "UNKNOWN";
  } catch {
    try { await client.query("ROLLBACK"); } catch { /* ignore */ }
    return "UNKNOWN";
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Entity creation dispatcher
// ---------------------------------------------------------------------------

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function createEntityInTx(
  entityType: string,
  rawData: Record<string, unknown>,
  resolvedData: Record<string, unknown> | null,
  initiatorUserId: string | null,
  tx: PrismaTx,
  /** serialized_assets only: the supplied tag to preserve (F-6), else null. */
  preserveTag: ParsedAssetTag | null = null
): Promise<string> {
  switch (entityType) {
    case "serialized_assets": {
      // assetTag must be pre-generated by executeRow and stored in rawData._assetTag
      const assetTag = rawData._assetTag as string;
      if (!assetTag) {
        throw new ImportExecutionError(
          "Asset tag was not pre-generated for this row.",
          "MISSING_ASSET_TAG"
        );
      }
      const col = columnReader("serialized_assets", rawData);
      const condStr = col("condition");
      // Correction B: Read FK UUIDs exclusively from resolvedData.
      // rawData contains human-readable Excel values and must never be used as a UUID source.
      const categoryId    = fk(resolvedData, "categoryId");
      const departmentId  = fk(resolvedData, "currentDepartmentId") ?? fk(resolvedData, "departmentId");
      const locationId    = fk(resolvedData, "currentLocationId")   ?? fk(resolvedData, "locationId");
      const assigneeId    = fk(resolvedData, "assigneeId");

      // H1: Execution-time guard — verify the resolved category is serialized.
      // This prevents a non-serialized category from being accepted even if
      // validation was bypassed or resolvedData was manipulated.
      if (!categoryId) {
        throw new ImportExecutionError(
          "Serialized asset import requires a resolved category UUID. Validate the batch before executing.",
          "MISSING_RESOLVED_CATEGORY"
        );
      }
      const catRows = await tx.$queryRaw<Array<{ isSerialized: boolean; tagPrefix: string | null }>>`
        SELECT "isSerialized", "tagPrefix" FROM "asset_categories" WHERE id = ${categoryId}::uuid
      `;
      if (catRows.length === 0) {
        throw new ImportExecutionError(
          `Category "${categoryId}" was not found. The resolved reference may be stale.`,
          "RESOLVED_CATEGORY_NOT_FOUND"
        );
      }
      if (!catRows[0]!.isSerialized) {
        throw new ImportExecutionError(
          "The resolved category is not a serialized asset category. Only serialized categories may be used for serialized asset imports.",
          "CATEGORY_NOT_SERIALIZED"
        );
      }

      if (preserveTag) {
        // Re-check against the category as it is now, then reserve under lock.
        if (assetTag !== preserveTag.raw ||
            (catRows[0]!.tagPrefix ?? "").toUpperCase() !== preserveTag.prefix) {
          throw new ImportExecutionError(
            `Asset tag "${preserveTag.raw}" no longer matches the category's tag prefix.`,
            "PRESERVED_TAG_PREFIX_CHANGED"
          );
        }
        await reservePreservedTagTx(tx, categoryId, preserveTag);
      }

      const result = await createAssetCore(
        {
          assetTag,
          name:               col("name"),
          categoryId,
          serialNumber:       col("serialNumber") || null,
          manufacturer:       col("manufacturer") || null,
          model:              col("model") || null,
          purchaseDate:       col("purchaseDate") || null,
          purchaseCost:       col("purchaseCost") ? Number(col("purchaseCost")) : null,
          warrantyExpiryDate: col("warrantyExpiryDate") || null,
          condition:          (condStr.toUpperCase() as import("../../generated/prisma/enums.js").AssetCondition) || "NEW",
          currentLocationId:  locationId,
          currentDepartmentId: departmentId,
          currentAssigneeId:  assigneeId,
          notes:              col("notes") || null,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "departments": {
      // Correction A: If the Excel row supplied a Manager Employee Number but
      // resolvedData has no managerEmployeeId, the manager was not resolved.
      // This means validation either was not run or produced an ERROR for this row.
      // Reject the row rather than silently creating a department without a manager.
      const col = columnReader("departments", rawData);
      const suppliedManagerNum = col("managerEmployeeNumber");
      if (suppliedManagerNum !== "" && !fk(resolvedData, "managerEmployeeId")) {
        throw new ImportExecutionError(
          `Manager Employee Number "${suppliedManagerNum}" was supplied but could not be resolved to an employee. Validate the batch before executing.`,
          "UNRESOLVED_MANAGER"
        );
      }
      // Correction B: Read resolved manager UUID exclusively from resolvedData.
      const managerEmployeeId = fk(resolvedData, "managerEmployeeId") ?? undefined;
      const result = await createDepartmentCore(
        {
          name:              col("name"),
          code:              col("code"),
          managerEmployeeId,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "locations": {
      // Correction B: Read resolved department UUID exclusively from resolvedData.
      const departmentId = fk(resolvedData, "departmentId") ?? undefined;
      const col = columnReader("locations", rawData);
      const result = await createLocationCore(
        {
          name:         col("name"),
          building:     col("building") || undefined,
          room:         col("room")     || undefined,
          departmentId,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "asset_categories": {
      const col = columnReader("asset_categories", rawData);
      const isSerStr = col("isSerialized").toLowerCase();
      const result = await createAssetCategoryCore(
        {
          name:         col("name"),
          tagPrefix:    col("tagPrefix")   || undefined,
          isSerialized: isSerStr === "true",
          description:  col("description") || undefined,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "vendors": {
      const col = columnReader("vendors", rawData);
      const result = await createVendorCore(
        {
          name:        col("name"),
          contactName: col("contactName") || undefined,
          email:       col("email")       || undefined,
          phone:       col("phone")       || undefined,
          address:     col("address")     || undefined,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "employees": {
      // Correction B: Read resolved FK UUIDs exclusively from resolvedData.
      const departmentId = fk(resolvedData, "departmentId") ?? undefined;
      const locationId   = fk(resolvedData, "locationId")   ?? undefined;
      const col = columnReader("employees", rawData);
      // F-7: honour a supplied status; blank or absent → ACTIVE. Validation
      // rejects anything else, so an unknown value here means validation was
      // bypassed — refuse rather than guess.
      const statusStr = col("status").toUpperCase();
      if (statusStr !== "" && !(Object.values(EmployeeStatus) as string[]).includes(statusStr)) {
        throw new ImportExecutionError(
          `Status "${col("status")}" is not a supported employee status (${Object.values(EmployeeStatus).join(", ")}).`,
          "INVALID_EMPLOYEE_STATUS"
        );
      }
      const result = await createEmployeeCore(
        {
          // Optional: a blank cell creates the employee with no number (NULL).
          employeeNumber: col("employeeNumber") || null,
          firstName:      col("firstName"),
          lastName:       col("lastName"),
          email:          col("email"),
          phone:          col("phone")    || undefined,
          jobTitle:       col("jobTitle") || undefined,
          departmentId,
          locationId,
          status:         statusStr === "" ? "ACTIVE" : (statusStr as EmployeeStatus),
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    case "stock_items": {
      const col = columnReader("stock_items", rawData);
      const openingQtyStr = col("openingQuantity");
      // H2: Reject fractional, negative, and non-numeric opening quantities.
      // Never silently floor/truncate — that would corrupt data if validation
      // is bypassed or resolvedData is manipulated.
      let openingQty = 0;
      if (openingQtyStr !== "") {
        const parsed = Number(openingQtyStr);
        if (isNaN(parsed)) {
          throw new ImportExecutionError(
            `Opening Quantity "${openingQtyStr}" is not a valid number.`,
            "INVALID_OPENING_QUANTITY"
          );
        }
        if (parsed < 0) {
          throw new ImportExecutionError(
            `Opening Quantity ${parsed} is negative. Only non-negative integers are accepted.`,
            "INVALID_OPENING_QUANTITY"
          );
        }
        if (!Number.isInteger(parsed)) {
          throw new ImportExecutionError(
            `Opening Quantity ${parsed} is fractional. Only whole-number quantities are accepted.`,
            "INVALID_OPENING_QUANTITY"
          );
        }
        openingQty = parsed;
      }
      // Correction B: Read resolved category UUID exclusively from resolvedData.
      const categoryId = fk(resolvedData, "categoryId");
      const result = await createStockItemCore(
        {
          name:             col("name"),
          sku:              col("sku"),
          categoryId,
          unit:             col("unit") || null,
          minimumQuantity:  col("minimumQuantity") !== ""
                              ? Number(col("minimumQuantity"))
                              : null,
          openingQuantity:  openingQty > 0 ? openingQty : null,
          notes:            col("notes") || null,
        },
        initiatorUserId,
        tx
      );
      return result.id;
    }
    default:
      throw new ImportExecutionError(
        `Unknown entity type: ${entityType}`,
        "UNKNOWN_ENTITY_TYPE"
      );
  }
}

// ---------------------------------------------------------------------------
// Per-row execution
// ---------------------------------------------------------------------------

/**
 * Execute a single import row atomically.
 * Returns "success", "domain_failure", "retry", or "abort".
 */
async function executeRow(
  batchId: string,
  row: BatchRowRecord,
  entityType: string,
  leaseToken: string,
  initiatorUserId: string | null
): Promise<"success" | "domain_failure" | "retry" | "abort"> {
  let attempt = 0;

  const rawData      = row.rawData      as Record<string, unknown>;
  const resolvedData = (row.resolvedData as Record<string, unknown> | null) ?? null;

  // For serialized_assets: pre-generate the tag before the transaction.
  // On assets_assetTag_key P2002, we regenerate and retry.
  let preGeneratedTag: string | null = null;

  // Resolve category info for asset tag generation (done once, cached)
  let assetCategoryId: string | null = null;
  let assetTagPrefix: string | null = null;
  let assetTagYear: number | null = null;

  // F-6: what to do with a supplied Asset Tag (preserve or replace, and why).
  let tagPlan: AssetTagPlan = { supplied: null, preserve: null, replacementReason: null };

  if (entityType === "serialized_assets") {
    // Correction B: Read categoryId exclusively from resolvedData for tag generation.
    assetCategoryId = fk(resolvedData, "categoryId");
    assetTagYear = new Date().getFullYear();

    try {
      if (assetCategoryId) {
        const catRows = await prisma.$queryRaw<Array<{ tagPrefix: string | null }>>`
          SELECT "tagPrefix" FROM "asset_categories" WHERE id = ${assetCategoryId}::uuid
        `;
        assetTagPrefix = catRows[0]?.tagPrefix ?? null;
      }
      tagPlan = await planAssetTag(rawData, resolvedData, assetTagPrefix);
      if (tagPlan.preserve) {
        preGeneratedTag = tagPlan.preserve.raw;
      } else if (assetCategoryId && assetTagPrefix) {
        preGeneratedTag = await generateAssetTag(assetCategoryId, assetTagPrefix, assetTagYear);
      }
    } catch {
      // Planning/generation failure (e.g. ambiguous column, sequence exhausted):
      // stop the batch rather than create an asset with an unexplained tag.
      return "abort";
    }
    // If no categoryId or no prefix: createEntityInTx will fail with INFRASTRUCTURE
    // (category validation should have caught this at upload time)
  }

  /** Switch a preserve plan to a generated replacement after a conflict. */
  const fallBackToReplacement = async (reason: AssetTagReplacementReason): Promise<boolean> => {
    tagPlan = { supplied: tagPlan.supplied, preserve: null, replacementReason: reason };
    if (!assetCategoryId || !assetTagPrefix || !assetTagYear) return false;
    try {
      preGeneratedTag = await generateAssetTag(assetCategoryId, assetTagPrefix, assetTagYear);
      return true;
    } catch {
      return false;
    }
  };

  while (attempt < ROW_RETRY_LIMIT) {
    attempt++;

    try {
      // For assets: inject the pre-generated tag into rawData for createEntityInTx
      const effectiveRawData: Record<string, unknown> =
        entityType === "serialized_assets" && preGeneratedTag
          ? { ...rawData, _assetTag: preGeneratedTag }
          : rawData;

      await prisma.$transaction(async (tx) => {
        // Verify lease ownership under batch lock
        const leaseCheck = await tx.$queryRaw<Array<{
          leaseToken: string | null;
          leaseValid: boolean;
        }>>`
          SELECT
            "leaseToken",
            ("leaseExpiresAt" > clock_timestamp()) AS "leaseValid"
          FROM "import_batches"
          WHERE "id" = ${batchId}::uuid
          FOR UPDATE
        `;

        if (
          leaseCheck.length === 0 ||
          leaseCheck[0]!.leaseToken !== leaseToken ||
          !leaseCheck[0]!.leaseValid
        ) {
          throw new ImportExecutionError("Lease lost during row execution.", "LEASE_LOST");
        }

        // Create entity — pass resolvedData so FK UUIDs are consumed correctly
        const entityId = await createEntityInTx(
          entityType,
          effectiveRawData,
          resolvedData,
          initiatorUserId,
          tx,
          tagPlan.preserve
        );

        // Mark row SUCCESS + increment counter (atomic with entity creation)
        await updateRowStatusTx(
          {
            rowId:           row.id,
            newStatus:       "SUCCESS",
            createdEntityId: entityId,
          },
          tx
        );

        // F-6: record what happened to a supplied tag (same transaction).
        const note = preGeneratedTag ? assetTagNote(tagPlan, preGeneratedTag, assetTagPrefix) : null;
        if (note) {
          const notes: ImportRowExecutionNotes = { assetTag: note };
          await tx.importRow.update({
            where: { id: row.id },
            data:  { executionNotes: notes as unknown as object },
          });
        }
      });

      return "success";

    } catch (err) {
      // Lease lost — abort immediately
      if (
        err instanceof ImportExecutionError &&
        (err.code === "LEASE_LOST" || err.code === "LEASE_EXPIRED")
      ) {
        return "abort";
      }

      // Domain errors from execution guards — mark row FAILED, continue batch
      if (
        err instanceof ImportExecutionError &&
        err.code === "UNRESOLVED_MANAGER"
      ) {
        await markRowFailed(batchId, row.id, leaseToken, err.message);
        return "domain_failure";
      }

      // F-6: the tag we tried to preserve turned out to be taken (a competing
      // import or another asset got it after validation) or its category
      // prefix changed. Replace it, report why, and retry. This switch happens
      // at most once per row and does not consume a retry attempt.
      if (entityType === "serialized_assets" && tagPlan.preserve && (
            isAssetTagUniqueViolation(err) ||
            (err instanceof ImportExecutionError &&
             (err.code === "PRESERVED_TAG_TAKEN" || err.code === "PRESERVED_TAG_PREFIX_CHANGED")))) {
        const reason: AssetTagReplacementReason =
          err instanceof ImportExecutionError && err.code === "PRESERVED_TAG_PREFIX_CHANGED"
            ? "PREFIX_MISMATCH" : "CONFLICT_EXISTING_ASSET";
        if (!(await fallBackToReplacement(reason))) return "abort";
        attempt--;
        continue;
      }

      // Asset tag collision — regenerate tag and retry
      if (entityType === "serialized_assets" && isAssetTagUniqueViolation(err)) {
        if (attempt < ROW_RETRY_LIMIT && assetCategoryId && assetTagPrefix && assetTagYear) {
          try {
            preGeneratedTag = await generateAssetTag(assetCategoryId, assetTagPrefix, assetTagYear);
          } catch {
            return "abort";
          }
          continue;
        }
        // Exhausted retries on tag collision — abort
        return "abort";
      }

      const norm = classifyImportError(err);

      switch (norm.kind) {
        case "DOMAIN_CONFLICT":
        case "EXPECTED_FK_VIOLATION":
          // Mark row FAILED with error message
          await markRowFailed(batchId, row.id, leaseToken, norm.message);
          return "domain_failure";

        case "SERIALIZATION_FAILURE":
        case "DEADLOCK":
          // Retry the whole row transaction
          if (attempt < ROW_RETRY_LIMIT) continue;
          // Exhausted retries — abort execution
          return "abort";

        case "TX_TIMEOUT": {
          // P2028 — determine phase via recovery
          const outcome = await recoverAmbiguousCommit(batchId, row.id, leaseToken);
          if (outcome === "SUCCESS") return "success";
          if (outcome === "PENDING") {
            // Confirmed rollback — retry if attempts remain
            if (attempt < ROW_RETRY_LIMIT) continue;
          }
          // UNKNOWN or exhausted — abort
          return "abort";
        }

        case "AMBIGUOUS_COMMIT": {
          const outcome = await recoverAmbiguousCommit(batchId, row.id, leaseToken);
          if (outcome === "SUCCESS") return "success";
          if (outcome === "PENDING") {
            if (attempt < ROW_RETRY_LIMIT) continue;
          }
          return "abort";
        }

        case "CONFIRMED_ROLLBACK":
          if (attempt < ROW_RETRY_LIMIT) continue;
          return "abort";

        case "INFRASTRUCTURE":
        default:
          return "abort";
      }
    }
  }

  return "abort";
}

// ---------------------------------------------------------------------------
// Mark row FAILED (lease-verified)
// ---------------------------------------------------------------------------

async function markRowFailed(
  batchId: string,
  rowId: string,
  leaseToken: string,
  errorMessage: string
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Verify lease under batch lock
    const leaseCheck = await tx.$queryRaw<Array<{
      leaseToken: string | null;
      leaseValid: boolean;
    }>>`
      SELECT
        "leaseToken",
        ("leaseExpiresAt" > clock_timestamp()) AS "leaseValid"
      FROM "import_batches"
      WHERE "id" = ${batchId}::uuid
      FOR UPDATE
    `;

    if (
      leaseCheck.length === 0 ||
      leaseCheck[0]!.leaseToken !== leaseToken ||
      !leaseCheck[0]!.leaseValid
    ) {
      throw new ImportExecutionError("Lease lost while marking row failed.", "LEASE_LOST");
    }

    await updateRowStatusTx(
      { rowId, newStatus: "FAILED", errorMessage },
      tx
    );
  });
}

// ---------------------------------------------------------------------------
// Main execution entry point
// ---------------------------------------------------------------------------

export async function executeBatch(
  batchId: string,
  initiatorUserId: string | null
): Promise<ExecutionOutcome> {
  // ── 1. Acquire lease ──────────────────────────────────────────────────────
  let leaseToken: string;
  try {
    const acq = await acquireLease(batchId);
    leaseToken = acq.leaseToken;
  } catch (err) {
    if (err instanceof ImportExecutionError) {
      throw err; // propagate to controller for 409 response
    }
    throw err;
  }

  // ── 2. Load PENDING rows ──────────────────────────────────────────────────
  const pendingRows = await prisma.$queryRaw<BatchRowRecord[]>`
    SELECT id, "rowNumber", status, "rawData", "resolvedData"
    FROM   "import_rows"
    WHERE  "batchId" = ${batchId}::uuid
      AND  "status"  = 'PENDING'
    ORDER BY "rowNumber" ASC
  `;

  if (pendingRows.length === 0) {
    // All rows already SUCCESS (recovery scenario) — finalize
    try {
      const finalStatus = await finalizeAndReleaseLease(batchId, leaseToken);
      return { status: finalStatus };
    } catch {
      const confirmed = await abortBatch(batchId, leaseToken, "Finalization failed with no pending rows.");
      return {
        status: "FAILED",
        confirmed,
        errorMessage: "Finalization failed with no pending rows.",
      };
    }
  }

  // ── 3. Fetch entity type ──────────────────────────────────────────────────
  const batchMeta = await prisma.$queryRaw<Array<{ entityType: string }>>`
    SELECT "entityType" FROM "import_batches" WHERE "id" = ${batchId}::uuid
  `;
  const entityType = batchMeta[0]?.entityType ?? "";

  // ── 4. Process rows ───────────────────────────────────────────────────────
  let rowsSinceRenewal = 0;
  let lastRenewalTime  = Date.now();
  let abortReason: string | null = null;

  for (const row of pendingRows) {
    // Renewal check
    const now = Date.now();
    if (
      rowsSinceRenewal >= RENEWAL_ROWS ||
      (now - lastRenewalTime) >= RENEWAL_SECS * 1000
    ) {
      const renewed = await renewLease(batchId, leaseToken);
      if (!renewed) {
        abortReason = "Lease renewal failed — lease was taken by another process.";
        break;
      }
      rowsSinceRenewal = 0;
      lastRenewalTime  = now;
    }

    const outcome = await executeRow(
      batchId, row, entityType, leaseToken, initiatorUserId
    );

    rowsSinceRenewal++;

    if (outcome === "abort") {
      abortReason = `Execution aborted at row ${row.rowNumber}.`;
      break;
    }
    // "success" and "domain_failure" continue to next row
  }

  // ── 5. Finalize or abort ──────────────────────────────────────────────────
  if (abortReason !== null) {
    const confirmed = await abortBatch(batchId, leaseToken, abortReason);
    return {
      status: "FAILED",
      confirmed,
      errorMessage: abortReason,
    };
  }

  try {
    const finalStatus = await finalizeAndReleaseLease(batchId, leaseToken);
    return { status: finalStatus };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const confirmed = await abortBatch(batchId, leaseToken, msg);
    return {
      status: "FAILED",
      confirmed,
      errorMessage: msg,
    };
  }
}
