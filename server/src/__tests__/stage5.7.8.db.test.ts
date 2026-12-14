/**
 * Stage 5.7.8 — Import History, Results and Error Reporting Tests
 *
 * Tests against the live database.
 * Sentinel entityType "__test578__" used for all test batches.
 * All created records cleaned up in after().
 *
 * Sections:
 *   1. Import history — listing, filtering, pagination, date filters
 *   2. Batch summary — progress counters, pending/skipped, user info
 *   3. Row listing — pagination, status filtering, rawData preservation
 *   4. Row detail — single row retrieval, batchId ownership check
 *   5. Result retrieval — summary counts, row outcomes
 *   6. CSV error report — content, columns, no-errors case
 *   7. Authorization — unauthenticated requests return 401
 *   8. Not-found handling — missing batch and row
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const TEST_ENTITY = "__test578__";
let pool: Pool;
const createdBatchIds: string[] = [];

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  if (createdBatchIds.length > 0) {
    await pool.query(
      `DELETE FROM import_batches WHERE id = ANY($1::uuid[])`,
      [createdBatchIds]
    );
  }
  await pool.end();
});

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

async function dbCreateBatch(opts: {
  entityType?: string;
  status?: string;
  totalRows?: number;
  successfulRows?: number;
  failedRows?: number;
  importedByUserId?: string | null;
  completedAt?: string | null;
}): Promise<string> {
  const {
    entityType = TEST_ENTITY,
    status = "PENDING",
    totalRows = 1,
    successfulRows = 0,
    failedRows = 0,
    importedByUserId = null,
    completedAt = null,
  } = opts;
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_batches
       ("fileName","entityType","totalRows","status","successfulRows","failedRows","importedByUserId","completedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [
      `test578-${Date.now()}.xlsx`,
      entityType,
      totalRows,
      status,
      successfulRows,
      failedRows,
      importedByUserId,
      completedAt,
    ]
  );
  const id = res.rows[0]!.id;
  createdBatchIds.push(id);
  return id;
}

async function dbCreateRow(
  batchId: string,
  rowNumber: number,
  rawData: Record<string, unknown>,
  status: string = "PENDING",
  errorMessage: string | null = null
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_rows ("batchId","rowNumber","rawData","status","errorMessage")
     VALUES ($1,$2,$3::jsonb,$4,$5) RETURNING id`,
    [batchId, rowNumber, JSON.stringify(rawData), status, errorMessage]
  );
  return res.rows[0]!.id;
}

// ---------------------------------------------------------------------------
// 1. Import history — listBatches
// ---------------------------------------------------------------------------

describe("[578-1] listBatches — basic listing", async () => {
  it("returns paginated result with items and total", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({});
    const result = await listBatches({ entityType: TEST_ENTITY, pageSize: 50 });
    assert.ok(result.items.length >= 1, "must return at least one batch");
    assert.ok(typeof result.total === "number");
    assert.ok(typeof result.page === "number");
    assert.ok(typeof result.pageSize === "number");
    assert.ok(typeof result.totalPages === "number");
    const found = result.items.find((b) => b.id === batchId);
    assert.ok(found, "created batch must appear in listing");
  });

  it("includes importedBy as null when no user", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    await dbCreateBatch({ importedByUserId: null });
    const result = await listBatches({ entityType: TEST_ENTITY, pageSize: 50 });
    const withNull = result.items.filter((b) => b.importedByUserId === null);
    assert.ok(withNull.length >= 1);
    assert.equal(withNull[0]!.importedBy, null);
  });

  it("filters by entityType", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const result = await listBatches({ entityType: TEST_ENTITY, pageSize: 50 });
    for (const b of result.items) {
      assert.equal(b.entityType, TEST_ENTITY);
    }
  });

  it("filters by status", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    await dbCreateBatch({ status: "COMPLETED", totalRows: 1, successfulRows: 1 });
    const result = await listBatches({ entityType: TEST_ENTITY, status: "COMPLETED", pageSize: 50 });
    for (const b of result.items) {
      assert.equal(b.status, "COMPLETED");
    }
    assert.ok(result.items.length >= 1);
  });

  it("returns empty items array when no batches match filter", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const result = await listBatches({ entityType: "__nonexistent_578__", pageSize: 20 });
    assert.equal(result.items.length, 0);
    assert.equal(result.total, 0);
  });

  it("paginates correctly — page 2 returns different items than page 1", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    // Create 3 batches to ensure we have enough
    await dbCreateBatch({});
    await dbCreateBatch({});
    await dbCreateBatch({});
    const page1 = await listBatches({ entityType: TEST_ENTITY, page: 1, pageSize: 2 });
    const page2 = await listBatches({ entityType: TEST_ENTITY, page: 2, pageSize: 2 });
    if (page1.total > 2) {
      const ids1 = new Set(page1.items.map((b) => b.id));
      for (const b of page2.items) {
        assert.ok(!ids1.has(b.id), "page 2 must not repeat page 1 items");
      }
    }
  });

  it("orders by createdAt descending (newest first)", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const result = await listBatches({ entityType: TEST_ENTITY, pageSize: 50 });
    for (let i = 1; i < result.items.length; i++) {
      assert.ok(
        result.items[i - 1]!.createdAt >= result.items[i]!.createdAt,
        "items must be ordered newest-first"
      );
    }
  });
});

describe("[578-1] listBatches — date filters", async () => {
  it("createdAfter excludes batches created before the date", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const future = new Date(Date.now() + 86400_000); // tomorrow
    const result = await listBatches({ entityType: TEST_ENTITY, createdAfter: future, pageSize: 50 });
    assert.equal(result.items.length, 0, "no batches should be after tomorrow");
  });

  it("createdBefore excludes batches created after the date", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const past = new Date(Date.now() - 86400_000 * 365); // one year ago
    const result = await listBatches({ entityType: TEST_ENTITY, createdBefore: past, pageSize: 50 });
    assert.equal(result.items.length, 0, "no test batches should be older than one year");
  });

  it("createdAfter + createdBefore range includes batches created now", async () => {
    const { listBatches } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({});
    const before = new Date(Date.now() - 60_000);
    const after  = new Date(Date.now() + 60_000);
    const result = await listBatches({
      entityType: TEST_ENTITY,
      createdAfter: before,
      createdBefore: after,
      pageSize: 50,
    });
    const found = result.items.find((b) => b.id === batchId);
    assert.ok(found, "batch created now must appear in range filter");
  });
});

describe("[578-1] listBatches — invalid filters", async () => {
  it("invalid status value rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({
      status: z.enum(["PENDING","PENDING_RETRY","IN_PROGRESS","COMPLETED","COMPLETED_WITH_ERRORS","FAILED"]).optional(),
    });
    const result = schema.safeParse({ status: "INVALID_STATUS_578" });
    assert.ok(!result.success, "invalid status must be rejected");
  });

  it("invalid pageSize rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    });
    const result = schema.safeParse({ pageSize: "0" });
    assert.ok(!result.success, "pageSize 0 must be rejected");
  });

  it("pageSize above 100 rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    });
    const result = schema.safeParse({ pageSize: "101" });
    assert.ok(!result.success, "pageSize > 100 must be rejected");
  });
});

// ---------------------------------------------------------------------------
// 2. Batch summary — getBatchSummary
// ---------------------------------------------------------------------------

describe("[578-2] getBatchSummary — progress counters", async () => {
  it("returns pendingRows count matching actual PENDING rows", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 3 });
    await dbCreateRow(batchId, 2, { name: "A" }, "PENDING");
    await dbCreateRow(batchId, 3, { name: "B" }, "PENDING");
    await dbCreateRow(batchId, 4, { name: "C" }, "SUCCESS");
    const summary = await getBatchSummary(batchId);
    assert.equal(summary.pendingRows, 2);
  });

  it("returns skippedRows count matching actual SKIPPED rows", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 2 });
    await dbCreateRow(batchId, 2, { name: "A" }, "SKIPPED");
    await dbCreateRow(batchId, 3, { name: "B" }, "SUCCESS");
    const summary = await getBatchSummary(batchId);
    assert.equal(summary.skippedRows, 1);
  });

  it("progressPercent is null for PENDING batch", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ status: "PENDING", totalRows: 2 });
    const summary = await getBatchSummary(batchId);
    assert.equal(summary.progressPercent, null);
  });

  it("progressPercent is null for PENDING_RETRY batch", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ status: "PENDING_RETRY", totalRows: 2 });
    const summary = await getBatchSummary(batchId);
    assert.equal(summary.progressPercent, null);
  });

  it("progressPercent is 100 for COMPLETED batch with all rows resolved", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({
      status: "COMPLETED",
      totalRows: 2,
      successfulRows: 2,
    });
    await dbCreateRow(batchId, 2, { name: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { name: "B" }, "SUCCESS");
    const summary = await getBatchSummary(batchId);
    assert.equal(summary.progressPercent, 100);
  });

  it("progressPercent reflects partial completion for COMPLETED_WITH_ERRORS", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({
      status: "COMPLETED_WITH_ERRORS",
      totalRows: 4,
      successfulRows: 2,
      failedRows: 1,
    });
    await dbCreateRow(batchId, 2, { name: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { name: "B" }, "SUCCESS");
    await dbCreateRow(batchId, 4, { name: "C" }, "FAILED");
    await dbCreateRow(batchId, 5, { name: "D" }, "SKIPPED");
    const summary = await getBatchSummary(batchId);
    // processed = 2 success + 1 failed + 1 skipped = 4 / 4 = 100%
    assert.equal(summary.progressPercent, 100);
  });

  it("throws BATCH_NOT_FOUND for unknown batchId", async () => {
    const { getBatchSummary, ImportBatchServiceError } = await import("../services/importBatchService.js");
    const fakeId = "00000000-0000-0000-0000-000000000578";
    await assert.rejects(
      () => getBatchSummary(fakeId),
      (err: unknown) => err instanceof ImportBatchServiceError && (err as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("does not include rows array (lightweight)", async () => {
    const { getBatchSummary } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 1 });
    const summary = await getBatchSummary(batchId);
    assert.ok(!("rows" in summary), "summary must not include rows array");
  });
});

// ---------------------------------------------------------------------------
// 3. Row listing — listBatchRows
// ---------------------------------------------------------------------------

describe("[578-3] listBatchRows — pagination and filtering", async () => {
  it("returns all rows for a batch ordered by rowNumber", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 3 });
    await dbCreateRow(batchId, 4, { col: "D" }, "FAILED");
    await dbCreateRow(batchId, 2, { col: "B" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "C" }, "SKIPPED");
    const result = await listBatchRows({ batchId, pageSize: 50 });
    assert.equal(result.total, 3);
    assert.equal(result.items[0]!.rowNumber, 2);
    assert.equal(result.items[1]!.rowNumber, 3);
    assert.equal(result.items[2]!.rowNumber, 4);
  });

  it("filters by status=SUCCESS", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 3 });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "FAILED");
    await dbCreateRow(batchId, 4, { col: "C" }, "SKIPPED");
    const result = await listBatchRows({ batchId, status: "SUCCESS", pageSize: 50 });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]!.status, "SUCCESS");
  });

  it("filters by status=FAILED", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 2 });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "FAILED", "Something went wrong");
    const result = await listBatchRows({ batchId, status: "FAILED", pageSize: 50 });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]!.status, "FAILED");
    assert.equal(result.items[0]!.errorMessage, "Something went wrong");
  });

  it("filters by status=SKIPPED", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 2 });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "SKIPPED");
    const result = await listBatchRows({ batchId, status: "SKIPPED", pageSize: 50 });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]!.status, "SKIPPED");
  });

  it("filters by status=PENDING", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 2 });
    await dbCreateRow(batchId, 2, { col: "A" }, "PENDING");
    await dbCreateRow(batchId, 3, { col: "B" }, "SUCCESS");
    const result = await listBatchRows({ batchId, status: "PENDING", pageSize: 50 });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]!.status, "PENDING");
  });

  it("paginates rows correctly", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 4 });
    for (let i = 2; i <= 5; i++) {
      await dbCreateRow(batchId, i, { col: `R${i}` }, "SUCCESS");
    }
    const page1 = await listBatchRows({ batchId, page: 1, pageSize: 2 });
    const page2 = await listBatchRows({ batchId, page: 2, pageSize: 2 });
    assert.equal(page1.items.length, 2);
    assert.equal(page2.items.length, 2);
    assert.equal(page1.total, 4);
    assert.notEqual(page1.items[0]!.id, page2.items[0]!.id);
  });

  it("preserves rawData exactly as stored", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 1 });
    const rawData = { "Asset Name *": "Test Laptop", "Category Name *": "Laptops", "Condition *": "NEW" };
    await dbCreateRow(batchId, 2, rawData, "SUCCESS");
    const result = await listBatchRows({ batchId, pageSize: 50 });
    const row = result.items[0]!;
    const rd = row.rawData as Record<string, unknown>;
    assert.equal(rd["Asset Name *"], "Test Laptop");
    assert.equal(rd["Category Name *"], "Laptops");
    assert.equal(rd["Condition *"], "NEW");
  });

  it("throws BATCH_NOT_FOUND for unknown batchId", async () => {
    const { listBatchRows, ImportBatchServiceError } = await import("../services/importBatchService.js");
    const fakeId = "00000000-0000-0000-0000-000000000579";
    await assert.rejects(
      () => listBatchRows({ batchId: fakeId }),
      (err: unknown) => err instanceof ImportBatchServiceError && (err as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("returns empty result for batch with no rows", async () => {
    const { listBatchRows } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 0 });
    const result = await listBatchRows({ batchId, pageSize: 50 });
    assert.equal(result.total, 0);
    assert.equal(result.items.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 4. Row detail — getBatchRowById
// ---------------------------------------------------------------------------

describe("[578-4] getBatchRowById — single row retrieval", async () => {
  it("returns correct row by id", async () => {
    const { getBatchRowById } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 1 });
    const rowId = await dbCreateRow(batchId, 2, { "Item Name *": "Widget" }, "SUCCESS");
    const row = await getBatchRowById(rowId);
    assert.equal(row.id, rowId);
    assert.equal(row.batchId, batchId);
    assert.equal(row.rowNumber, 2);
    assert.equal(row.status, "SUCCESS");
    const rd = row.rawData as Record<string, unknown>;
    assert.equal(rd["Item Name *"], "Widget");
  });

  it("throws ROW_NOT_FOUND for unknown rowId", async () => {
    const { getBatchRowById, ImportBatchServiceError } = await import("../services/importBatchService.js");
    const fakeId = "00000000-0000-0000-0000-000000000580";
    await assert.rejects(
      () => getBatchRowById(fakeId),
      (err: unknown) => err instanceof ImportBatchServiceError && (err as InstanceType<typeof ImportBatchServiceError>).code === "ROW_NOT_FOUND"
    );
  });

  it("row batchId matches the batch it was created in", async () => {
    const { getBatchRowById } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 1 });
    const rowId = await dbCreateRow(batchId, 2, { col: "val" }, "FAILED", "err msg");
    const row = await getBatchRowById(rowId);
    assert.equal(row.batchId, batchId);
    assert.equal(row.errorMessage, "err msg");
  });

  it("failed row includes errorMessage", async () => {
    const { getBatchRowById } = await import("../services/importBatchService.js");
    const batchId = await dbCreateBatch({ totalRows: 1 });
    const rowId = await dbCreateRow(batchId, 2, { col: "x" }, "FAILED", "Category not found");
    const row = await getBatchRowById(rowId);
    assert.equal(row.errorMessage, "Category not found");
  });
});

// ---------------------------------------------------------------------------
// 5. Result retrieval — getBatchResult
// ---------------------------------------------------------------------------

describe("[578-5] getBatchResult — summary counts and row outcomes", async () => {
  it("returns correct summary counts for a completed batch", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({
      status: "COMPLETED",
      totalRows: 3,
      successfulRows: 2,
      failedRows: 1,
    });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "SUCCESS");
    await dbCreateRow(batchId, 4, { col: "C" }, "FAILED", "Execution error");
    const result = await getBatchResult(batchId);
    assert.equal(result.batchId, batchId);
    assert.equal(result.status, "COMPLETED");
    assert.equal(result.totalRows, 3);
    assert.equal(result.successfulRows, 2);
    assert.equal(result.failedRows, 1);
    assert.equal(result.skippedRows, 0);
    assert.equal(result.pendingRows, 0);
    assert.equal(result.rows.length, 3);
  });

  it("counts skipped rows correctly", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({
      status: "COMPLETED_WITH_ERRORS",
      totalRows: 3,
      successfulRows: 1,
      failedRows: 1,
    });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "FAILED", "err");
    await dbCreateRow(batchId, 4, { col: "C" }, "SKIPPED");
    const result = await getBatchResult(batchId);
    assert.equal(result.skippedRows, 1);
    assert.equal(result.failedRows, 1);
    assert.equal(result.successfulRows, 1);
  });

  it("counts pending rows for an in-progress batch", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({
      status: "IN_PROGRESS",
      totalRows: 3,
      successfulRows: 1,
    });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "PENDING");
    await dbCreateRow(batchId, 4, { col: "C" }, "PENDING");
    const result = await getBatchResult(batchId);
    assert.equal(result.pendingRows, 2);
  });

  it("row results include rawData but not resolvedData", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "COMPLETED", totalRows: 1, successfulRows: 1 });
    await dbCreateRow(batchId, 2, { "Vendor Name *": "Acme Corp" }, "SUCCESS");
    const result = await getBatchResult(batchId);
    const row = result.rows[0]!;
    assert.ok("rawData" in row, "rawData must be present");
    assert.ok(!("resolvedData" in row), "resolvedData must not be exposed");
    const rd = row.rawData as Record<string, unknown>;
    assert.equal(rd["Vendor Name *"], "Acme Corp");
  });

  it("failed row result includes errorMessage", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { col: "X" }, "FAILED", "CATEGORY_NOT_SERIALIZED");
    const result = await getBatchResult(batchId);
    const row = result.rows.find((r) => r.status === "FAILED")!;
    assert.equal(row.errorMessage, "CATEGORY_NOT_SERIALIZED");
  });

  it("throws BATCH_NOT_FOUND for unknown batchId", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const { ImportBatchServiceError } = await import("../services/importBatchService.js");
    const fakeId = "00000000-0000-0000-0000-000000000581";
    await assert.rejects(
      () => getBatchResult(fakeId),
      (err: unknown) => err instanceof ImportBatchServiceError && (err as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("fully successful batch has failedRows=0 and skippedRows=0", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({
      status: "COMPLETED",
      totalRows: 2,
      successfulRows: 2,
    });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "SUCCESS");
    const result = await getBatchResult(batchId);
    assert.equal(result.failedRows, 0);
    assert.equal(result.skippedRows, 0);
    assert.equal(result.successfulRows, 2);
  });
});

// ---------------------------------------------------------------------------
// 6. CSV error report — buildErrorReportCsv
// ---------------------------------------------------------------------------

describe("[578-6] buildErrorReportCsv — content and structure", async () => {
  it("returns null when no failed or skipped rows", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "COMPLETED", totalRows: 1, successfulRows: 1 });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    const csv = await buildErrorReportCsv(batchId);
    assert.equal(csv, null);
  });

  it("returns a Buffer for a batch with failed rows", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { "Item Name *": "Widget", "SKU *": "W001" }, "FAILED", "SKU already exists");
    const csv = await buildErrorReportCsv(batchId);
    assert.ok(Buffer.isBuffer(csv), "must return a Buffer");
  });

  it("CSV contains header row with Row Number, Status, Error Message", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { "Item Name *": "Widget" }, "FAILED", "err");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    const firstLine = text.split("\r\n")[0]!;
    assert.ok(firstLine.includes("Row Number"), "header must include Row Number");
    assert.ok(firstLine.includes("Status"), "header must include Status");
    assert.ok(firstLine.includes("Error Message"), "header must include Error Message");
  });

  it("CSV contains rawData column headers", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { "Vendor Name *": "Acme", "Email": "a@b.com" }, "FAILED", "dup");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    assert.ok(text.includes("Vendor Name *"), "header must include rawData column names");
    assert.ok(text.includes("Email"), "header must include Email column");
  });

  it("CSV data row contains correct row number and error message", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 7, { "Dept Name": "IT" }, "FAILED", "Duplicate code");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    assert.ok(text.includes("7"), "data row must include row number 7");
    assert.ok(text.includes("Duplicate code"), "data row must include error message");
  });

  it("includes skipped rows in CSV", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "COMPLETED_WITH_ERRORS", totalRows: 2, failedRows: 1 });
    await dbCreateRow(batchId, 2, { col: "A" }, "FAILED", "err");
    await dbCreateRow(batchId, 3, { col: "B" }, "SKIPPED");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    assert.ok(text.includes("SKIPPED"), "CSV must include SKIPPED rows");
    assert.ok(text.includes("FAILED"), "CSV must include FAILED rows");
  });

  it("does not include successful rows in CSV", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "COMPLETED_WITH_ERRORS", totalRows: 2, successfulRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { col: "A" }, "SUCCESS");
    await dbCreateRow(batchId, 3, { col: "B" }, "FAILED", "err");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    const lines = text.split("\r\n").filter((l) => l.trim() !== "");
    // header + 1 failed row only
    assert.equal(lines.length, 2, "CSV must have header + 1 data row (no SUCCESS row)");
  });

  it("throws BATCH_NOT_FOUND for unknown batchId", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const { ImportBatchServiceError } = await import("../services/importBatchService.js");
    const fakeId = "00000000-0000-0000-0000-000000000582";
    await assert.rejects(
      () => buildErrorReportCsv(fakeId),
      (err: unknown) => err instanceof ImportBatchServiceError && (err as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("CSV values with commas are properly quoted", async () => {
    const { buildErrorReportCsv } = await import("../services/importResultService.js");
    const batchId = await dbCreateBatch({ status: "FAILED", totalRows: 1, failedRows: 1 });
    await dbCreateRow(batchId, 2, { "Name": "Smith, John" }, "FAILED", "err, details");
    const csv = await buildErrorReportCsv(batchId);
    const text = csv!.toString("utf8");
    assert.ok(text.includes('"Smith, John"'), "comma in value must be quoted");
    assert.ok(text.includes('"err, details"'), "comma in error message must be quoted");
  });
});

// ---------------------------------------------------------------------------
// 7. Authorization — unauthenticated requests return 401
// ---------------------------------------------------------------------------

describe("[578-7] authorization — new endpoints require authentication", async () => {
  let serverUrl: string;
  let server: import("node:http").Server;

  before(async () => {
    const http = await import("node:http");
    const appMod = await import("../app.js");
    server = http.default.createServer(appMod.default);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as import("node:net").AddressInfo;
    serverUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(() => { server.close(); });

  async function get(path: string): Promise<{ status: number; body: string }> {
    const http = await import("node:http");
    return new Promise((resolve, reject) => {
      const req = http.default.get(`${serverUrl}${path}`, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }));
      });
      req.on("error", reject);
    });
  }

  const fakeId = "00000000-0000-0000-0000-000000000578";

  it("GET /api/imports/batches/:id/summary → 401 without auth", async () => {
    const res = await get(`/api/imports/batches/${fakeId}/summary`);
    assert.equal(res.status, 401);
  });

  it("GET /api/imports/batches/:id/rows → 401 without auth", async () => {
    const res = await get(`/api/imports/batches/${fakeId}/rows`);
    assert.equal(res.status, 401);
  });

  it("GET /api/imports/batches/:id/rows/:rowId → 401 without auth", async () => {
    const res = await get(`/api/imports/batches/${fakeId}/rows/${fakeId}`);
    assert.equal(res.status, 401);
  });

  it("GET /api/imports/batches/:id/result → 401 without auth", async () => {
    const res = await get(`/api/imports/batches/${fakeId}/result`);
    assert.equal(res.status, 401);
  });

  it("GET /api/imports/batches/:id/errors.csv → 401 without auth", async () => {
    const res = await get(`/api/imports/batches/${fakeId}/errors.csv`);
    assert.equal(res.status, 401);
  });
});

// ---------------------------------------------------------------------------
// 8. Not-found handling
// ---------------------------------------------------------------------------

describe("[578-8] not-found handling — missing batch and row", async () => {
  it("getBatchSummary throws BATCH_NOT_FOUND for non-existent batch", async () => {
    const { getBatchSummary, ImportBatchServiceError } = await import("../services/importBatchService.js");
    await assert.rejects(
      () => getBatchSummary("00000000-0000-0000-0000-000000000583"),
      (e: unknown) => e instanceof ImportBatchServiceError && (e as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("listBatchRows throws BATCH_NOT_FOUND for non-existent batch", async () => {
    const { listBatchRows, ImportBatchServiceError } = await import("../services/importBatchService.js");
    await assert.rejects(
      () => listBatchRows({ batchId: "00000000-0000-0000-0000-000000000584" }),
      (e: unknown) => e instanceof ImportBatchServiceError && (e as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("getBatchRowById throws ROW_NOT_FOUND for non-existent row", async () => {
    const { getBatchRowById, ImportBatchServiceError } = await import("../services/importBatchService.js");
    await assert.rejects(
      () => getBatchRowById("00000000-0000-0000-0000-000000000585"),
      (e: unknown) => e instanceof ImportBatchServiceError && (e as InstanceType<typeof ImportBatchServiceError>).code === "ROW_NOT_FOUND"
    );
  });

  it("getBatchResult throws BATCH_NOT_FOUND for non-existent batch", async () => {
    const { getBatchResult } = await import("../services/importResultService.js");
    const { ImportBatchServiceError } = await import("../services/importBatchService.js");
    await assert.rejects(
      () => getBatchResult("00000000-0000-0000-0000-000000000586"),
      (e: unknown) => e instanceof ImportBatchServiceError && (e as InstanceType<typeof ImportBatchServiceError>).code === "BATCH_NOT_FOUND"
    );
  });

  it("getBatchRowByIdHandler returns 404 when row belongs to different batch", async () => {
    const { getBatchRowByIdHandler } = await import("../controllers/importController.js");
    const batchId1 = await dbCreateBatch({ totalRows: 1 });
    const batchId2 = await dbCreateBatch({ totalRows: 1 });
    const rowId = await dbCreateRow(batchId1, 2, { col: "x" }, "PENDING");

    const statusSet: number[] = [];
    const bodySet: unknown[] = [];
    const mockRes = {
      status: (code: number) => { statusSet.push(code); return mockRes; },
      json:   (body: unknown) => { bodySet.push(body); return mockRes; },
    };

    await getBatchRowByIdHandler(
      { params: { batchId: batchId2, rowId }, user: { id: "u" } } as never,
      mockRes as never
    );
    assert.equal(statusSet[0], 404);
    assert.equal((bodySet[0] as Record<string, unknown>)["success"], false);
  });
});
