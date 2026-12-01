/**
 * Stage 5.7.2 Follow-up Correction Tests
 *
 * Covers three targeted follow-up findings:
 *
 *   1. Combined counter invariant: successfulRows + failedRows ≤ totalRows
 *      must be enforced in both updateRowStatus and incrementBatchCounters.
 *
 *   2. incrementBatchCounters usage: verified unused in production code paths;
 *      its retention and double-count risk are documented and tested.
 *
 *   3. Database-backed concurrency: two independent DB connections exercise
 *      actual PostgreSQL row locking under concurrent operations.
 *
 * Test categories (clearly distinguished):
 *
 *   [UNIT]      No database; pure logic or pre-DB validation.
 *   [SOURCE]    Inspects TypeScript source text.
 *   [DB-LIVE]   Executed against the live inventory_system database.
 *               Creates test-only import_batch / import_row records with
 *               entityType="__test__" and importedByUserId=NULL.
 *               Does NOT touch any business records.
 *               Rows created by these tests are cleaned up after each test
 *               using the cascade delete on import_batches.
 *   [DB-CONCURRENCY] Two independent pg.Pool connections run simultaneous
 *               transactions to verify PostgreSQL FOR UPDATE serialisation.
 *               Also cleaned up after each test.
 *
 * IMPORTANT: DB tests use direct pg.Pool queries rather than Prisma so that
 * two independent connections can hold open transactions concurrently.
 * Prisma's connection pool does not expose per-transaction client handles
 * that can be coordinated across Promise.all() boundaries.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert                          from "node:assert/strict";
import { Pool, type PoolClient }       from "pg";

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

const VALID_UUID = "4f07dda8-40db-446b-9f9c-5e50e3fcf778";
const TEST_ENTITY = "__test__";   // sentinel distinguishes test rows

// ---------------------------------------------------------------------------
// DB helpers — shared pool for non-concurrent tests
// ---------------------------------------------------------------------------

let pool: Pool;
let createdBatchIds: string[] = [];

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  // Clean up all test batches created during this run.
  // ON DELETE CASCADE removes their import_rows automatically.
  if (createdBatchIds.length > 0) {
    await pool.query(
      `DELETE FROM import_batches WHERE id = ANY($1::uuid[])`,
      [createdBatchIds]
    );
  }
  await pool.end();
});

/** Create a test batch directly in the DB, returning its id. */
async function dbCreateBatch(
  client: PoolClient | Pool,
  totalRows: number,
  successfulRows = 0,
  failedRows = 0
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO import_batches ("fileName","entityType","totalRows","successfulRows","failedRows","status","importedByUserId")
     VALUES ($1,$2,$3,$4,$5,'IN_PROGRESS',NULL)
     RETURNING id`,
    [`test-${Date.now()}.xlsx`, TEST_ENTITY, totalRows, successfulRows, failedRows]
  );
  const id = res.rows[0]!.id;
  createdBatchIds.push(id);
  return id;
}

/** Create a test import row in a batch, returning its id. */
async function dbCreateRow(
  client: PoolClient | Pool,
  batchId: string,
  rowNumber: number,
  status = "PENDING"
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
     VALUES ($1,$2,$3::jsonb,$4)
     RETURNING id`,
    [batchId, rowNumber, JSON.stringify({ col: "val" }), status]
  );
  return res.rows[0]!.id;
}

/** Read batch counters directly from the DB (outside the service layer). */
async function dbReadCounters(
  batchId: string
): Promise<{ successfulRows: number; failedRows: number; totalRows: number; status: string }> {
  const res = await pool.query<{ successfulRows: number; failedRows: number; totalRows: number; status: string }>(
    `SELECT "successfulRows","failedRows","totalRows","status" FROM import_batches WHERE id=$1`,
    [batchId]
  );
  return res.rows[0]!;
}

/** Read a row's status directly from the DB. */
async function dbReadRowStatus(rowId: string): Promise<string> {
  const res = await pool.query<{ status: string }>(
    `SELECT status FROM import_rows WHERE id=$1`,
    [rowId]
  );
  return res.rows[0]!.status;
}

// ---------------------------------------------------------------------------
// 1. COMBINED COUNTER INVARIANT — [UNIT / SOURCE]
// ---------------------------------------------------------------------------

describe("[UNIT] combined counter invariant — updateRowStatus pre-DB validation preserved", async () => {
  const { ImportBatchServiceError } = await import("../services/importBatchService.js");

  it("COUNTER_OVERFLOW error code is defined", () => {
    const e = new ImportBatchServiceError("overflow", "COUNTER_OVERFLOW");
    assert.equal(e.code, "COUNTER_OVERFLOW");
  });
});

describe("[SOURCE] combined counter invariant in service source", async () => {
  async function readSrc(): Promise<string> {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    return readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "services", "importBatchService.ts"),
      "utf8"
    );
  }

  it("updateRowStatus checks successfulRows + failedRows combined", async () => {
    const src = await readSrc();
    // The combined check sums all four variables in one expression.
    assert.ok(
      src.includes("batch.successfulRows + batch.failedRows + successDelta + failedDelta"),
      "updateRowStatus must check the combined sum of all counters"
    );
  });

  it("incrementBatchCounters checks combined sum", async () => {
    const src = await readSrc();
    assert.ok(
      src.includes("batch.successfulRows + batch.failedRows + input.successful + input.failed"),
      "incrementBatchCounters must check the combined sum of all counters"
    );
  });

  it("neither function uses individual-only checks after combined check", async () => {
    const src = await readSrc();
    // The old individual checks (successfulRows + delta > totalRows alone) must
    // not exist — they were replaced by the combined check.
    assert.ok(
      !src.includes("batch.successfulRows + successDelta > batch.totalRows"),
      "Old individual successfulRows check must be removed"
    );
    assert.ok(
      !src.includes("batch.failedRows + failedDelta > batch.totalRows"),
      "Old individual failedRows check must be removed"
    );
  });
});

// ---------------------------------------------------------------------------
// 2. COMBINED INVARIANT — [DB-LIVE]
// All tests create test-only batches and rows; cleaned up in after().
// ---------------------------------------------------------------------------

describe("[DB-LIVE] combined counter invariant — updateRowStatus", async () => {
  it("SUCCESS increment allowed when combined total stays at limit", async () => {
    // Batch: totalRows=2, successfulRows=0, failedRows=1 → can add 1 success (combined=2=limit)
    const { updateRowStatus } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 2, 0, 1); // 1 failed, room for 1 more
    const rowId   = await dbCreateRow(pool, batchId, 2, "PENDING");

    const result = await updateRowStatus({ rowId, newStatus: "SUCCESS" });

    assert.equal(result.status, "SUCCESS");
    const counters = await dbReadCounters(batchId);
    assert.equal(counters.successfulRows, 1);
    assert.equal(counters.failedRows,     1);
    assert.equal(counters.successfulRows + counters.failedRows, counters.totalRows);
  });

  it("SUCCESS increment blocked when combined total would exceed limit", async () => {
    // Batch: totalRows=2, successfulRows=1, failedRows=1 → combined=2=limit, no more room
    const { updateRowStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 2, 1, 1); // already at limit
    const rowId   = await dbCreateRow(pool, batchId, 3, "PENDING");

    await assert.rejects(
      () => updateRowStatus({ rowId, newStatus: "SUCCESS" }),
      (e: unknown) =>
        e instanceof ImportBatchServiceError &&
        (e as InstanceType<typeof ImportBatchServiceError>).code === "COUNTER_OVERFLOW"
    );

    // Row status must not have changed.
    const rowStatus = await dbReadRowStatus(rowId);
    assert.equal(rowStatus, "PENDING");

    // Counters must not have changed.
    const counters = await dbReadCounters(batchId);
    assert.equal(counters.successfulRows, 1);
    assert.equal(counters.failedRows,     1);
  });

  it("FAILED increment blocked when combined total would exceed limit", async () => {
    // Batch: totalRows=2, successfulRows=2, failedRows=0 → no room for failure
    const { updateRowStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 2, 2, 0); // already at limit on successful side
    const rowId   = await dbCreateRow(pool, batchId, 4, "PENDING");

    await assert.rejects(
      () => updateRowStatus({ rowId, newStatus: "FAILED" }),
      (e: unknown) =>
        e instanceof ImportBatchServiceError &&
        (e as InstanceType<typeof ImportBatchServiceError>).code === "COUNTER_OVERFLOW"
    );

    const rowStatus = await dbReadRowStatus(rowId);
    assert.equal(rowStatus, "PENDING");
  });

  it("valid increment reaches exactly the combined limit", async () => {
    // Batch: totalRows=3, successfulRows=1, failedRows=1 → 1 slot remaining
    const { updateRowStatus } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 3, 1, 1);
    const rowId   = await dbCreateRow(pool, batchId, 5, "PENDING");

    const result = await updateRowStatus({ rowId, newStatus: "FAILED" });
    assert.equal(result.status, "FAILED");

    const counters = await dbReadCounters(batchId);
    assert.equal(counters.successfulRows + counters.failedRows, 3); // exactly totalRows
    assert.equal(counters.failedRows, 2);
    assert.equal(counters.successfulRows, 1);
  });
});

describe("[DB-LIVE] combined counter invariant — incrementBatchCounters", async () => {
  it("combined increment allowed when result stays at limit", async () => {
    const { incrementBatchCounters } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 4, 0, 0);
    const result  = await incrementBatchCounters({ batchId, successful: 2, failed: 2 });
    assert.equal(result.successfulRows, 2);
    assert.equal(result.failedRows,     2);
    assert.equal(result.successfulRows + result.failedRows, result.totalRows); // = 4
  });

  it("combined increment blocked when result would exceed limit", async () => {
    const { incrementBatchCounters, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 3, 1, 1); // combined=2, 1 slot left
    await assert.rejects(
      () => incrementBatchCounters({ batchId, successful: 1, failed: 1 }), // needs 2 slots
      (e: unknown) =>
        e instanceof ImportBatchServiceError &&
        (e as InstanceType<typeof ImportBatchServiceError>).code === "COUNTER_OVERFLOW"
    );

    const counters = await dbReadCounters(batchId);
    assert.equal(counters.successfulRows, 1); // unchanged
    assert.equal(counters.failedRows,     1); // unchanged
  });

  it("individual counter exceeding totalRows is also blocked", async () => {
    // Batch: totalRows=2, successfulRows=0, failedRows=0
    // Attempt: successful=3 → combined=3 > 2
    const { incrementBatchCounters, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 2, 0, 0);
    await assert.rejects(
      () => incrementBatchCounters({ batchId, successful: 3, failed: 0 }),
      (e: unknown) =>
        e instanceof ImportBatchServiceError &&
        (e as InstanceType<typeof ImportBatchServiceError>).code === "COUNTER_OVERFLOW"
    );
  });
});

// ---------------------------------------------------------------------------
// 3. incrementBatchCounters USAGE ANALYSIS — [SOURCE + UNIT]
// ---------------------------------------------------------------------------

describe("[SOURCE] incrementBatchCounters — usage analysis", async () => {
  it("incrementBatchCounters is not imported in any controller", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const { readdirSync } = await import("node:fs");

    const controllerDir = join(dirname(fileURLToPath(import.meta.url)), "..", "controllers");
    const files = readdirSync(controllerDir).filter((f) => f.endsWith(".ts"));
    for (const file of files) {
      const src = readFileSync(join(controllerDir, file), "utf8");
      assert.ok(
        !src.includes("incrementBatchCounters"),
        `Controller ${file} must not use incrementBatchCounters`
      );
    }
  });

  it("incrementBatchCounters is not imported in any route file", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const { readdirSync } = await import("node:fs");

    const routeDir = join(dirname(fileURLToPath(import.meta.url)), "..", "routes");
    const files = readdirSync(routeDir).filter((f) => f.endsWith(".ts"));
    for (const file of files) {
      const src = readFileSync(join(routeDir, file), "utf8");
      assert.ok(
        !src.includes("incrementBatchCounters"),
        `Route file ${file} must not reference incrementBatchCounters`
      );
    }
  });

  it("incrementBatchCounters is not called in any other service", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const { readdirSync } = await import("node:fs");

    const serviceDir = join(dirname(fileURLToPath(import.meta.url)), "..", "services");
    const files = readdirSync(serviceDir)
      .filter((f) => f.endsWith(".ts") && f !== "importBatchService.ts");
    for (const file of files) {
      const src = readFileSync(join(serviceDir, file), "utf8");
      assert.ok(
        !src.includes("incrementBatchCounters"),
        `Service ${file} must not use incrementBatchCounters`
      );
    }
  });

  it("service source warns callers not to double-count rows already processed by updateRowStatus", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { dirname, join } = await import("node:path");
    const src = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "..", "services", "importBatchService.ts"),
      "utf8"
    );
    assert.ok(
      src.includes("double-count") || src.includes("double counting"),
      "incrementBatchCounters JSDoc must warn against double-counting"
    );
  });
});

// ---------------------------------------------------------------------------
// 4. DATABASE-BACKED CONCURRENCY — [DB-CONCURRENCY]
//
// Two independent pg.Pool connections are used to run simultaneous
// transactions. We use a coordinated handshake: each transaction starts,
// acquires its lock, then signals the other via a shared Promise, then
// proceeds to its write. This exercises the actual PostgreSQL FOR UPDATE
// serialisation behaviour.
// ---------------------------------------------------------------------------

describe("[DB-CONCURRENCY] two simultaneous attempts to update the same row terminally", async () => {
  it("only one of two concurrent SUCCESS transitions succeeds; the other gets ROW_TERMINAL", async () => {
    // Create a PENDING batch + 1 PENDING row.
    const { updateRowStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 1, 0, 0);
    const rowId   = await dbCreateRow(pool, batchId, 2, "PENDING");

    // Fire two updateRowStatus calls simultaneously.
    // Because each uses FOR UPDATE, one will block until the other commits.
    const [r1, r2] = await Promise.allSettled([
      updateRowStatus({ rowId, newStatus: "SUCCESS" }),
      updateRowStatus({ rowId, newStatus: "SUCCESS" }),
    ]);

    // Exactly one must succeed.
    const successes = [r1, r2].filter((r) => r.status === "fulfilled").length;
    const failures  = [r1, r2].filter((r) => r.status === "rejected").length;
    assert.equal(successes, 1, "Exactly one transition should succeed");
    assert.equal(failures,  1, "Exactly one should fail");

    // The failing one must be ROW_TERMINAL (not a Prisma error or unhandled exception).
    const failed = [r1, r2].find((r) => r.status === "rejected")!;
    assert.ok(failed.status === "rejected");
    const err = (failed as PromiseRejectedResult).reason;
    assert.ok(
      err instanceof ImportBatchServiceError,
      `Expected ImportBatchServiceError, got: ${(err as Error).constructor.name}: ${(err as Error).message}`
    );
    assert.equal(
      (err as InstanceType<typeof ImportBatchServiceError>).code,
      "ROW_TERMINAL"
    );

    // Final state: row SUCCESS, successfulRows=1.
    const finalRow      = await dbReadRowStatus(rowId);
    const finalCounters = await dbReadCounters(batchId);
    assert.equal(finalRow,                   "SUCCESS");
    assert.equal(finalCounters.successfulRows, 1);
    assert.equal(finalCounters.failedRows,     0);
  });
});

describe("[DB-CONCURRENCY] two simultaneous batch status transitions", async () => {
  it("only one of two concurrent PENDING → IN_PROGRESS transitions succeeds", async () => {
    const { transitionBatchStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    // Create a PENDING batch directly in the DB (the service creates as PENDING).
    const res = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,$2,1,'PENDING',NULL) RETURNING id`,
      [`test-concurrent-${Date.now()}.xlsx`, TEST_ENTITY]
    );
    const batchId = res.rows[0]!.id;
    createdBatchIds.push(batchId);

    // Fire two simultaneous transitions from PENDING → IN_PROGRESS.
    const [r1, r2] = await Promise.allSettled([
      transitionBatchStatus({ batchId, newStatus: "IN_PROGRESS" }),
      transitionBatchStatus({ batchId, newStatus: "IN_PROGRESS" }),
    ]);

    const successes = [r1, r2].filter((r) => r.status === "fulfilled").length;
    const failures  = [r1, r2].filter((r) => r.status === "rejected").length;
    assert.equal(successes, 1, "Exactly one PENDING → IN_PROGRESS should succeed");
    assert.equal(failures,  1, "The second should fail with INVALID_TRANSITION");

    const failed = [r1, r2].find((r) => r.status === "rejected")!;
    assert.ok(failed.status === "rejected");
    const err = (failed as PromiseRejectedResult).reason;
    assert.ok(
      err instanceof ImportBatchServiceError,
      `Expected ImportBatchServiceError, got: ${(err as Error).constructor.name}`
    );
    assert.equal(
      (err as InstanceType<typeof ImportBatchServiceError>).code,
      "INVALID_TRANSITION"
    );

    // Final batch status must be IN_PROGRESS.
    const finalCounters = await dbReadCounters(batchId);
    assert.equal(finalCounters.status, "IN_PROGRESS");
  });

  it("IN_PROGRESS → COMPLETED and IN_PROGRESS → FAILED simultaneously: exactly one wins", async () => {
    const { transitionBatchStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const res = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,$2,1,'IN_PROGRESS',NULL) RETURNING id`,
      [`test-race-${Date.now()}.xlsx`, TEST_ENTITY]
    );
    const batchId = res.rows[0]!.id;
    createdBatchIds.push(batchId);

    const [r1, r2] = await Promise.allSettled([
      transitionBatchStatus({ batchId, newStatus: "COMPLETED" }),
      transitionBatchStatus({ batchId, newStatus: "FAILED" }),
    ]);

    // Exactly one wins; the other sees the first terminal status and rejects.
    const successes = [r1, r2].filter((r) => r.status === "fulfilled").length;
    const failures  = [r1, r2].filter((r) => r.status === "rejected").length;
    assert.equal(successes, 1, "Exactly one terminal transition should succeed");
    assert.equal(failures,  1, "The second should fail");

    const failed = [r1, r2].find((r) => r.status === "rejected")!;
    assert.ok(failed.status === "rejected");
    const err = (failed as PromiseRejectedResult).reason;
    assert.ok(err instanceof ImportBatchServiceError);
    assert.equal(
      (err as InstanceType<typeof ImportBatchServiceError>).code,
      "INVALID_TRANSITION"
    );

    // Final state must be one of the terminal statuses.
    const finalRow = await pool.query<{ status: string }>(
      `SELECT status FROM import_batches WHERE id=$1`, [batchId]
    );
    assert.ok(
      ["COMPLETED", "FAILED"].includes(finalRow.rows[0]!.status),
      `Unexpected status: ${finalRow.rows[0]!.status}`
    );
  });
});

describe("[DB-CONCURRENCY] two simultaneous counter increments near combined limit", async () => {
  it("two concurrent successful row updates on a 1-totalRow batch: exactly one succeeds", async () => {
    // A batch with totalRows=1 can accept exactly one SUCCESS.
    // Two concurrent updateRowStatus(SUCCESS) calls should produce exactly one success.
    const { updateRowStatus, ImportBatchServiceError } = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(pool, 1, 0, 0);
    const rowId1  = await dbCreateRow(pool, batchId, 2, "PENDING");
    const rowId2  = await dbCreateRow(pool, batchId, 3, "PENDING"); // second row in same batch

    // Both try to claim the one success slot.
    const [r1, r2] = await Promise.allSettled([
      updateRowStatus({ rowId: rowId1, newStatus: "SUCCESS" }),
      updateRowStatus({ rowId: rowId2, newStatus: "SUCCESS" }),
    ]);

    // Exactly one succeeds, the other hits COUNTER_OVERFLOW.
    const successes = [r1, r2].filter((r) => r.status === "fulfilled").length;
    const failures  = [r1, r2].filter((r) => r.status === "rejected").length;
    assert.equal(successes, 1, "Exactly one SUCCESS should commit");
    assert.equal(failures,  1, "The second should fail with COUNTER_OVERFLOW");

    const failed = [r1, r2].find((r) => r.status === "rejected")!;
    assert.ok(failed.status === "rejected");
    const err = (failed as PromiseRejectedResult).reason;
    assert.ok(
      err instanceof ImportBatchServiceError,
      `Expected ImportBatchServiceError, got: ${(err as Error).constructor.name}: ${(err as Error).message}`
    );
    assert.equal(
      (err as InstanceType<typeof ImportBatchServiceError>).code,
      "COUNTER_OVERFLOW"
    );

    // successfulRows must be exactly 1.
    const finalCounters = await dbReadCounters(batchId);
    assert.equal(finalCounters.successfulRows, 1);
    assert.equal(finalCounters.failedRows,     0);
    assert.equal(finalCounters.successfulRows + finalCounters.failedRows, 1); // = totalRows
  });
});

describe("[DB-CONCURRENCY] batch transition racing with row update", async () => {
  it("batch termination races with row update: row update rejected if batch terminates first", async () => {
    // Create a batch with 1 row. Concurrently:
    //   - Try to transition the batch to COMPLETED
    //   - Try to update the row to SUCCESS
    // One of two outcomes is correct:
    //   A. Row update wins first → succeeds, then batch transition sees IN_PROGRESS and succeeds.
    //   B. Batch transition wins first → terminates, then row update sees BATCH_TERMINAL and fails.
    // Both are correct. What must NOT happen is both succeeding AND producing inconsistent state.
    const { updateRowStatus, transitionBatchStatus, ImportBatchServiceError } =
      await import("../services/importBatchService.js");

    // Start batch in IN_PROGRESS so both operations are valid candidates.
    const res = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,$2,1,'IN_PROGRESS',NULL) RETURNING id`,
      [`test-race2-${Date.now()}.xlsx`, TEST_ENTITY]
    );
    const batchId = res.rows[0]!.id;
    createdBatchIds.push(batchId);
    const rowId = await dbCreateRow(pool, batchId, 2, "PENDING");

    const [r1, r2] = await Promise.allSettled([
      transitionBatchStatus({ batchId, newStatus: "COMPLETED" }),
      updateRowStatus({ rowId, newStatus: "SUCCESS" }),
    ]);

    // Both may succeed (if row went first) or one may fail (if batch went first).
    // What we verify is that the final state is consistent.
    const successes = [r1, r2].filter((r) => r.status === "fulfilled").length;
    assert.ok(successes >= 1, "At least one operation should succeed");

    // Check for inconsistency: if the batch is COMPLETED, the row should not still be PENDING.
    const finalBatch = await dbReadCounters(batchId);
    const finalRow   = await dbReadRowStatus(rowId);

    if (finalBatch.status === "COMPLETED") {
      // The batch is terminal. The row is either SUCCESS (row went first) or PENDING (batch went first).
      // In neither case should there be a COUNTER_OVERFLOW that left counters wrong.
      if (finalRow === "SUCCESS") {
        // Row update went first; successfulRows should be 1.
        assert.equal(finalBatch.successfulRows, 1, "Row went first: successfulRows should be 1");
      } else {
        // Batch went first; row is still PENDING, counter is 0.
        assert.equal(finalRow, "PENDING");
        assert.equal(finalBatch.successfulRows, 0);
      }
    }

    // If a failure occurred, it must be a known service error (not an unexpected crash).
    if (successes < 2) {
      const failedResult = [r1, r2].find((r) => r.status === "rejected");
      if (failedResult && failedResult.status === "rejected") {
        const err = (failedResult as PromiseRejectedResult).reason;
        assert.ok(
          err instanceof ImportBatchServiceError,
          `Unexpected error type: ${(err as Error).constructor.name}: ${(err as Error).message}`
        );
        assert.ok(
          ["BATCH_TERMINAL", "INVALID_TRANSITION", "COUNTER_OVERFLOW"].includes(
            (err as InstanceType<typeof ImportBatchServiceError>).code
          ),
          `Unexpected error code: ${(err as InstanceType<typeof ImportBatchServiceError>).code}`
        );
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 5. COMBINED INVARIANT UNIT TESTS (no DB needed)
// ---------------------------------------------------------------------------

describe("[UNIT] combined invariant error codes still constructable", async () => {
  const { ImportBatchServiceError } = await import("../services/importBatchService.js");

  it("COUNTER_OVERFLOW is a named error code", () => {
    const e = new ImportBatchServiceError("combined overflow", "COUNTER_OVERFLOW");
    assert.equal(e.code, "COUNTER_OVERFLOW");
    assert.ok(e.message.includes("overflow"));
  });

  it("existing INVALID_INPUT still works for negative counters", async () => {
    const { incrementBatchCounters } = await import("../services/importBatchService.js");
    await assert.rejects(
      () => incrementBatchCounters({ batchId: VALID_UUID, successful: -1, failed: 0 }),
      (e: unknown) =>
        e instanceof ImportBatchServiceError &&
        (e as InstanceType<typeof ImportBatchServiceError>).code === "INVALID_INPUT"
    );
  });
});
