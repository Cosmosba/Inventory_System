/**
 * Prisma / pg error normalisation for import execution.
 *
 * Verified against @prisma/adapter-pg 7.10.1 + PostgreSQL:
 *
 *   P2002 meta path: err.meta.driverAdapterError.cause.constraint.index
 *                    err.meta.driverAdapterError.cause.table
 *   P2003 meta path: err.meta.driverAdapterError.cause.constraint.index
 *   P2025 meta path: err.meta.operation  (record-not-found, NOT an FK error)
 *   PrismaClientKnownRequestError is NOT exported from generated client —
 *   classification uses err.code string checks only.
 *
 * Error categories
 * ----------------
 *   DOMAIN_CONFLICT        Expected unique-constraint violation on a known entity table.
 *   EXPECTED_FK_VIOLATION  Expected FK violation on a known entity FK constraint.
 *   SERIALIZATION_FAILURE  PostgreSQL 40001 — safe to retry the whole row tx.
 *   DEADLOCK               PostgreSQL 40P01 — safe to retry the whole row tx.
 *   TX_TIMEOUT             P2028 — must inspect phase before retrying.
 *   AMBIGUOUS_COMMIT       Connection lost after COMMIT was sent — outcome unknown.
 *   CONFIRMED_ROLLBACK     Connection lost before COMMIT — rollback confirmed.
 *   INFRASTRUCTURE         Anything else — abort execution.
 */

// ---------------------------------------------------------------------------
// Known entity-table unique constraints
// ---------------------------------------------------------------------------

/**
 * Maps PostgreSQL unique-constraint index name → entity table name.
 * Only constraints on the five import-target entity tables are listed.
 * Any P2002 whose constraint is NOT in this map is classified INFRASTRUCTURE.
 */
const KNOWN_UNIQUE_CONSTRAINTS: ReadonlyMap<string, string> = new Map([
  // departments
  ["departments_code_key",                       "departments"],
  // employees
  ["employees_employeeNumber_key",               "employees"],
  ["employees_email_key",                        "employees"],
  // asset_categories
  ["asset_categories_name_key",                  "asset_categories"],
  ["asset_categories_tag_prefix_unique",         "asset_categories"],
  // assets — serialNumber duplicate is a domain conflict (row FAILED, not abort)
  // assetTag duplicate is handled separately via TAG_COLLISION retry in executeRow
  ["assets_serialNumber_key",                    "assets"],
  // stock_items — SKU duplicate is a domain conflict (row FAILED, not abort)
  ["stock_items_sku_key",                        "stock_items"],
  // locations — no unique constraints by design
  // vendors   — no unique constraints by design
]);

/**
 * Maps PostgreSQL FK constraint index name → entity table name.
 * Only FK constraints whose violation is an expected domain conflict
 * (e.g. referencing a non-existent department) are listed.
 * Unknown FK violations are classified INFRASTRUCTURE.
 */
const KNOWN_FK_CONSTRAINTS: ReadonlyMap<string, string> = new Map([
  ["locations_departmentId_fkey",    "locations"],
  ["employees_departmentId_fkey",    "employees"],
  ["employees_locationId_fkey",      "employees"],
]);

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type ImportErrorKind =
  | "DOMAIN_CONFLICT"
  | "EXPECTED_FK_VIOLATION"
  | "SERIALIZATION_FAILURE"
  | "DEADLOCK"
  | "TX_TIMEOUT"
  | "AMBIGUOUS_COMMIT"
  | "CONFIRMED_ROLLBACK"
  | "INFRASTRUCTURE";

export interface NormalisedImportError {
  kind: ImportErrorKind;
  /** Human-readable message for row errorMessage or execution log. */
  message: string;
  /** Original error for diagnostics. */
  original: unknown;
  /** Constraint name for DOMAIN_CONFLICT / EXPECTED_FK_VIOLATION. */
  constraintName?: string;
  /** Table name for DOMAIN_CONFLICT / EXPECTED_FK_VIOLATION. */
  tableName?: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

interface PrismaLikeError {
  code?: string;
  message?: string;
  meta?: {
    driverAdapterError?: {
      cause?: {
        originalCode?: string;
        kind?: string;
        constraint?: { index?: string };
        table?: string;
        detail?: string;
      };
    };
    operation?: string;
    modelName?: string;
  };
}

function isPrismaError(e: unknown): e is PrismaLikeError {
  return (
    typeof e === "object" &&
    e !== null &&
    typeof (e as Record<string, unknown>)["code"] === "string" &&
    String((e as Record<string, unknown>)["code"]).startsWith("P")
  );
}

function getDriverCause(e: PrismaLikeError) {
  return e.meta?.driverAdapterError?.cause;
}

function getConstraintIndex(e: PrismaLikeError): string | undefined {
  return getDriverCause(e)?.constraint?.index;
}

function getTable(e: PrismaLikeError): string | undefined {
  return getDriverCause(e)?.table;
}

function getOriginalPgCode(e: PrismaLikeError): string | undefined {
  return getDriverCause(e)?.originalCode;
}

// ---------------------------------------------------------------------------
// Main classifier
// ---------------------------------------------------------------------------

/**
 * Classify a caught error from a row transaction into one of the seven
 * ImportErrorKind categories.
 *
 * Call this from the catch block of every prisma.$transaction() in the
 * execution path.  Never call it for errors from writeAuditTx — those
 * must always abort execution regardless of classification.
 */
export function classifyImportError(e: unknown): NormalisedImportError {
  // ── Prisma known-request errors ──────────────────────────────────────────
  if (isPrismaError(e)) {
    const code = e.code!;

    // P2002 — unique constraint violation
    if (code === "P2002") {
      const constraintName = getConstraintIndex(e);
      const tableName      = getTable(e) ?? KNOWN_UNIQUE_CONSTRAINTS.get(constraintName ?? "");

      if (constraintName && KNOWN_UNIQUE_CONSTRAINTS.has(constraintName)) {
        return {
          kind: "DOMAIN_CONFLICT",
          message: `Duplicate value violates unique constraint "${constraintName}" on table "${tableName}".`,
          original: e,
          constraintName,
          tableName,
        };
      }
      // Unknown unique constraint — infrastructure
      return {
        kind: "INFRASTRUCTURE",
        message: `Unexpected unique constraint violation: ${constraintName ?? "unknown"} — ${e.message ?? ""}`,
        original: e,
        constraintName,
      };
    }

    // P2003 — FK constraint violation
    if (code === "P2003") {
      const constraintName = getConstraintIndex(e);

      if (constraintName && KNOWN_FK_CONSTRAINTS.has(constraintName)) {
        const tableName = KNOWN_FK_CONSTRAINTS.get(constraintName);
        return {
          kind: "EXPECTED_FK_VIOLATION",
          message: `Foreign key constraint violation: "${constraintName}" on table "${tableName}".`,
          original: e,
          constraintName,
          tableName,
        };
      }
      // Unknown FK constraint — infrastructure
      return {
        kind: "INFRASTRUCTURE",
        message: `Unexpected FK constraint violation: ${constraintName ?? "unknown"} — ${e.message ?? ""}`,
        original: e,
        constraintName,
      };
    }

    // P2025 — record not found (NOT an FK violation — see verified metadata)
    if (code === "P2025") {
      return {
        kind: "INFRASTRUCTURE",
        message: `Record not found during import row transaction (operation: ${e.meta?.operation ?? "unknown"}). This is unexpected.`,
        original: e,
      };
    }

    // P2028 — transaction timeout / connection issue
    // Do NOT automatically retry — caller must inspect phase first.
    if (code === "P2028") {
      return {
        kind: "TX_TIMEOUT",
        message: `Transaction API error (P2028): ${e.message ?? ""}`,
        original: e,
      };
    }

    // Other Prisma codes — infrastructure
    return {
      kind: "INFRASTRUCTURE",
      message: `Prisma error ${code}: ${e.message ?? ""}`,
      original: e,
    };
  }

  // ── Raw pg / driver errors ───────────────────────────────────────────────
  const err = e as Record<string, unknown>;
  const pgCode = typeof err["code"] === "string" ? err["code"] : undefined;

  if (pgCode === "40001") {
    return {
      kind: "SERIALIZATION_FAILURE",
      message: "Transaction serialization failure (40001) — safe to retry.",
      original: e,
    };
  }

  if (pgCode === "40P01") {
    return {
      kind: "DEADLOCK",
      message: "Deadlock detected (40P01) — safe to retry.",
      original: e,
    };
  }

  // ── Connection / network errors ──────────────────────────────────────────
  // Node.js / pg connection errors that arrive before the COMMIT is sent
  // are confirmed rollbacks.  Errors that arrive after COMMIT is sent
  // (ambiguous commit) are handled separately by the execution service
  // using the recovery pool — they never reach this classifier as raw errors.
  const msg = typeof err["message"] === "string" ? err["message"] : "";
  const nodeCode = typeof err["code"] === "string" ? err["code"] : "";

  // pg client errors that indicate the connection was lost before commit
  if (
    nodeCode === "ECONNRESET" ||
    nodeCode === "ECONNREFUSED" ||
    nodeCode === "EPIPE" ||
    nodeCode === "ETIMEDOUT" ||
    msg.includes("Connection terminated unexpectedly") ||
    msg.includes("Client was closed and is not queryable")
  ) {
    return {
      kind: "CONFIRMED_ROLLBACK",
      message: `Connection lost before COMMIT (${nodeCode || "unknown"}): ${msg.slice(0, 200)}`,
      original: e,
    };
  }

  // Everything else
  return {
    kind: "INFRASTRUCTURE",
    message: `Unexpected error: ${msg.slice(0, 300)}`,
    original: e,
  };
}

/**
 * Returns a short human-readable description of a domain conflict or FK
 * violation suitable for storing in ImportRow.errorMessage.
 */
export function domainErrorMessage(norm: NormalisedImportError): string {
  return norm.message;
}
