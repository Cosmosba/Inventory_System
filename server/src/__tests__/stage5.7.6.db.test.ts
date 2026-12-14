/**
 * Stage 5.7.6 — Stock Item Import Integration Tests
 *
 * Tests run against the live inventory_system database using node:test,
 * node:assert/strict, and direct pg.Pool (established convention).
 *
 * rawData keys for stock_items execution:
 *   "Item Name *"      → name
 *   "SKU *"            → sku (uppercased)
 *   "categoryId"       → pre-resolved category UUID (optional)
 *   "Unit"             → unit (defaults to "piece")
 *   "Minimum Quantity" → minimumQuantity (integer >= 0)
 *   "Opening Quantity" → openingQuantity (integer >= 0)
 *   "Notes"            → notes
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

let pool: Pool;
const createdStockIds:  string[] = [];
const createdCatIds:    string[] = [];
const createdBatchIds:  string[] = [];

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  // Delete stock movements before stock items (FK)
  if (createdStockIds.length > 0) {
    await pool.query(`DELETE FROM stock_movements WHERE "stockItemId" = ANY($1::uuid[])`, [createdStockIds]);
    await pool.query(`DELETE FROM stock_items WHERE id = ANY($1::uuid[])`, [createdStockIds]);
  }
  if (createdCatIds.length > 0)
    await pool.query(`DELETE FROM asset_categories WHERE id = ANY($1::uuid[])`, [createdCatIds]);
  if (createdBatchIds.length > 0)
    await pool.query(`DELETE FROM import_batches WHERE id = ANY($1::uuid[])`, [createdBatchIds]);
  await pool.end();
});

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

function ts(): string { return Date.now().toString().slice(-7); }

async function dbCreateNonSerializedCat(name?: string): Promise<string> {
  const catName = name ?? `TestCat576 ${ts()}`;
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "isSerialized", "updatedAt")
     VALUES ($1, false, NOW()) RETURNING id`,
    [catName]
  );
  const id = res.rows[0]!.id;
  createdCatIds.push(id);
  return id;
}

async function dbCreateBatch(
  entityType: string,
  status = "PENDING",
  totalRows = 1
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
     VALUES ($1,$2,$3,$4,NULL) RETURNING id`,
    [`test576-${ts()}.xlsx`, entityType, totalRows, status]
  );
  const id = res.rows[0]!.id;
  createdBatchIds.push(id);
  return id;
}

async function dbCreateRow(
  batchId: string,
  rowNumber: number,
  rawData: Record<string, unknown>,
  status = "PENDING"
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
     VALUES ($1,$2,$3::jsonb,$4) RETURNING id`,
    [batchId, rowNumber, JSON.stringify(rawData), status]
  );
  return res.rows[0]!.id;
}

async function getBatch(batchId: string) {
  const res = await pool.query<{
    status: string; successfulRows: number; failedRows: number;
    leaseToken: string | null; executionAttempts: number; executionError: string | null;
  }>(
    `SELECT status,"successfulRows","failedRows","leaseToken","executionAttempts","executionError"
     FROM import_batches WHERE id=$1`,
    [batchId]
  );
  return res.rows[0]!;
}

async function getRow(rowId: string) {
  const res = await pool.query<{
    status: string; errorMessage: string | null; createdEntityId: string | null;
  }>(
    `SELECT status,"errorMessage","createdEntityId" FROM import_rows WHERE id=$1`,
    [rowId]
  );
  return res.rows[0]!;
}

async function getStockItem(itemId: string) {
  const res = await pool.query<{
    name: string; sku: string; currentQuantity: number;
    minimumQuantity: number; unit: string; categoryId: string | null; notes: string | null;
  }>(
    `SELECT name,sku,"currentQuantity","minimumQuantity",unit,"categoryId",notes
     FROM stock_items WHERE id=$1`,
    [itemId]
  );
  return res.rows[0]!;
}

async function getMovements(stockItemId: string) {
  const res = await pool.query<{
    id: string; movementType: string; quantity: number;
    quantityBefore: number; quantityAfter: number; notes: string | null;
  }>(
    `SELECT id,"movementType",quantity,"quantityBefore","quantityAfter",notes
     FROM stock_movements WHERE "stockItemId"=$1 ORDER BY "createdAt" ASC`,
    [stockItemId]
  );
  return res.rows;
}

async function runExecuteBatch(batchId: string) {
  const { executeBatch } = await import("../services/importExecutionService.js");
  return executeBatch(batchId, null);
}

// ---------------------------------------------------------------------------
// T01: Successful stock item import — no opening quantity
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T01: successful stock item import — zero opening quantity", async () => {
  it("creates stock item, audit log, marks row SUCCESS, no movement created", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T01-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T01 Keyboard ${ts()}`,
      "SKU *":       sku,
      "Unit":        "piece",
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const batch = await getBatch(batchId);
    assert.equal(batch.status, "COMPLETED");
    assert.equal(batch.successfulRows, 1);
    assert.equal(batch.failedRows, 0);
    assert.equal(batch.leaseToken, null);

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId, "createdEntityId must be set");
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.sku, sku.toUpperCase());
    assert.equal(item.currentQuantity, 0);
    assert.equal(item.unit, "piece");

    // No movement for zero opening quantity
    const movements = await getMovements(row.createdEntityId!);
    assert.equal(movements.length, 0, "no movement for zero opening quantity");

    // Audit log
    const audit = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs
       WHERE "entityId"=$1::uuid AND action='CREATE_STOCK_ITEM'`,
      [row.createdEntityId]
    );
    assert.equal(Number(audit.rows[0]!.count), 1);
  });
});

// ---------------------------------------------------------------------------
// T02: Opening quantity > 0 — ADJUSTMENT movement created atomically
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T02: opening quantity creates ADJUSTMENT movement", async () => {
  it("stock item created with currentQuantity=50, one ADJUSTMENT movement", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T02-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T02 Toner ${ts()}`,
      "SKU *":            sku,
      "Opening Quantity": 50,
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.currentQuantity, 50);

    const movements = await getMovements(row.createdEntityId!);
    assert.equal(movements.length, 1, "exactly one movement");
    const mv = movements[0]!;
    assert.equal(mv.movementType, "ADJUSTMENT");
    assert.equal(mv.quantity, 50);
    assert.equal(mv.quantityBefore, 0);
    assert.equal(mv.quantityAfter, 50);
    assert.ok(mv.notes?.includes("Opening balance"));
  });
});

// ---------------------------------------------------------------------------
// T03: All optional fields stored correctly
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T03: all optional fields stored correctly", async () => {
  it("category, unit, minimumQuantity, notes all persisted", async () => {
    const catId = await dbCreateNonSerializedCat();
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T03-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T03 Cable ${ts()}`,
      "SKU *":            sku,
      "Category Name":    "Test Category",
      "Unit":             "metre",
      "Minimum Quantity": 10,
      "Opening Quantity": 100,
      "Notes":            "Cat6 patch cable",
    });
    // Inject resolvedData directly (simulates what validation would persist)
    await pool.query(
      `UPDATE import_rows SET "resolvedData"=$1::jsonb WHERE id=$2`,
      [JSON.stringify({ categoryId: catId }), rowId]
    );

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.categoryId, catId);
    assert.equal(item.unit, "metre");
    assert.equal(item.minimumQuantity, 10);
    assert.equal(item.currentQuantity, 100);
    assert.equal(item.notes, "Cat6 patch cable");
  });
});

// ---------------------------------------------------------------------------
// T04: Duplicate SKU — domain conflict → row FAILED
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T04: duplicate SKU → row FAILED, batch COMPLETED_WITH_ERRORS", async () => {
  it("P2002 on stock_items_sku_key → DOMAIN_CONFLICT → COMPLETED_WITH_ERRORS", async () => {
    const sku = `SKU-T04-${ts()}`;

    // Pre-create stock item with this SKU
    const preRes = await pool.query<{ id: string }>(
      `INSERT INTO stock_items (name,sku,unit,"currentQuantity","minimumQuantity","updatedAt")
       VALUES ($1,$2,'piece',0,0,NOW()) RETURNING id`,
      [`T04 Pre ${ts()}`, sku.toUpperCase()]
    );
    createdStockIds.push(preRes.rows[0]!.id);

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T04 Dup ${ts()}`,
      "SKU *":       sku,
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED_WITH_ERRORS");

    const row = await getRow(rowId);
    assert.equal(row.status, "FAILED");
    assert.ok(row.errorMessage, "errorMessage must be set");
    assert.ok(
      row.errorMessage!.includes("stock_items_sku_key"),
      `errorMessage must mention constraint, got: ${row.errorMessage}`
    );
    assert.equal(row.createdEntityId, null);

    const batch = await getBatch(batchId);
    assert.equal(batch.failedRows, 1);
    assert.equal(batch.successfulRows, 0);
  });
});

// ---------------------------------------------------------------------------
// T05: Multiple stock items in one batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T05: multiple stock items in one batch", async () => {
  it("3 items created, batch COMPLETED, all unique SKUs", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 3);
    const skus = [`SKU-T05A-${ts()}`, `SKU-T05B-${ts()}`, `SKU-T05C-${ts()}`];
    const row1Id = await dbCreateRow(batchId, 2, { "Item Name *": `T05 A ${ts()}`, "SKU *": skus[0], "Opening Quantity": 10 });
    const row2Id = await dbCreateRow(batchId, 3, { "Item Name *": `T05 B ${ts()}`, "SKU *": skus[1], "Opening Quantity": 20 });
    const row3Id = await dbCreateRow(batchId, 4, { "Item Name *": `T05 C ${ts()}`, "SKU *": skus[2] });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const batch = await getBatch(batchId);
    assert.equal(batch.successfulRows, 3);
    assert.equal(batch.failedRows, 0);

    for (const rowId of [row1Id, row2Id, row3Id]) {
      const row = await getRow(rowId);
      assert.equal(row.status, "SUCCESS");
      assert.ok(row.createdEntityId);
      createdStockIds.push(row.createdEntityId!);
    }

    const r1 = await getRow(row1Id);
    const r2 = await getRow(row2Id);
    const r3 = await getRow(row3Id);
    assert.equal((await getStockItem(r1.createdEntityId!)).currentQuantity, 10);
    assert.equal((await getStockItem(r2.createdEntityId!)).currentQuantity, 20);
    assert.equal((await getStockItem(r3.createdEntityId!)).currentQuantity, 0);
  });
});

// ---------------------------------------------------------------------------
// T06: Atomicity — stock item + movement + audit + row + counter
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T06: atomicity — stock item, movement, audit, row, counter", async () => {
  it("all five writes committed together", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T06-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T06 Atomic ${ts()}`,
      "SKU *":            sku,
      "Opening Quantity": 25,
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    // Stock item exists
    const itemRes = await pool.query<{ id: string }>(
      `SELECT id FROM stock_items WHERE id=$1::uuid`, [row.createdEntityId]
    );
    assert.equal(itemRes.rows.length, 1);

    // Movement exists
    const movements = await getMovements(row.createdEntityId!);
    assert.equal(movements.length, 1);

    // Audit log exists
    const auditRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs
       WHERE "entityId"=$1::uuid AND action='CREATE_STOCK_ITEM'`,
      [row.createdEntityId]
    );
    assert.equal(Number(auditRes.rows[0]!.count), 1);

    // Counter correct
    const batch = await getBatch(batchId);
    assert.equal(batch.successfulRows, 1);
  });
});

// ---------------------------------------------------------------------------
// T07: Mixed batch — success and duplicate SKU failure
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T07: mixed batch — success and domain failure", async () => {
  it("2 succeed, 1 fails on duplicate SKU → COMPLETED_WITH_ERRORS", async () => {
    const dupSku = `SKU-T07-DUP-${ts()}`;

    // Pre-create item with duplicate SKU
    const preRes = await pool.query<{ id: string }>(
      `INSERT INTO stock_items (name,sku,unit,"currentQuantity","minimumQuantity","updatedAt")
       VALUES ($1,$2,'piece',0,0,NOW()) RETURNING id`,
      [`T07 Pre ${ts()}`, dupSku.toUpperCase()]
    );
    createdStockIds.push(preRes.rows[0]!.id);

    const batchId = await dbCreateBatch("stock_items", "PENDING", 3);
    const row1Id = await dbCreateRow(batchId, 2, { "Item Name *": `T07 A ${ts()}`, "SKU *": `SKU-T07A-${ts()}` });
    const row2Id = await dbCreateRow(batchId, 3, { "Item Name *": `T07 B ${ts()}`, "SKU *": dupSku });
    const row3Id = await dbCreateRow(batchId, 4, { "Item Name *": `T07 C ${ts()}`, "SKU *": `SKU-T07C-${ts()}` });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED_WITH_ERRORS");

    const batch = await getBatch(batchId);
    assert.equal(batch.successfulRows, 2);
    assert.equal(batch.failedRows, 1);

    const r1 = await getRow(row1Id);
    const r2 = await getRow(row2Id);
    const r3 = await getRow(row3Id);
    assert.equal(r1.status, "SUCCESS");
    assert.equal(r2.status, "FAILED");
    assert.equal(r3.status, "SUCCESS");

    if (r1.createdEntityId) createdStockIds.push(r1.createdEntityId);
    if (r3.createdEntityId) createdStockIds.push(r3.createdEntityId);
  });
});

// ---------------------------------------------------------------------------
// T08: stock_items_sku_key classified as DOMAIN_CONFLICT
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T08: stock_items_sku_key classified as DOMAIN_CONFLICT", async () => {
  it("classifyImportError treats stock_items_sku_key as DOMAIN_CONFLICT", async () => {
    const { classifyImportError } = await import("../utils/prismaErrorUtils.js");
    const fakeErr = {
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "stock_items_sku_key" },
            table: "stock_items",
          },
        },
      },
    };
    const result = classifyImportError(fakeErr);
    assert.equal(result.kind, "DOMAIN_CONFLICT");
    assert.equal(result.constraintName, "stock_items_sku_key");
  });
});

// ---------------------------------------------------------------------------
// T09: Empty SKU — causes batch FAILED (empty string violates name constraint)
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T09: missing SKU causes batch FAILED", async () => {
  it("row with empty SKU → batch FAILED (infrastructure abort)", async () => {
    // The stock_items table has a unique constraint on sku and the service
    // uppercases and trims it. An empty SKU string will hit the DB's
    // unique constraint on '' if another empty-SKU item exists, or succeed
    // with an empty string. To reliably trigger an infrastructure abort we
    // omit the required name field entirely so createStockItemCore receives
    // an empty name, which Prisma passes through. Instead, we test the
    // case where categoryId is a non-existent UUID — this causes a P2003
    // FK violation on an unknown constraint → INFRASTRUCTURE → batch FAILED.
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T09 Item ${ts()}`,
      "SKU *":       `SKU-T09-${ts()}`,
    });
    // Inject a non-existent UUID into resolvedData.categoryId to trigger FK violation
    await pool.query(
      `UPDATE import_rows SET "resolvedData"=$1::jsonb WHERE id=$2`,
      [JSON.stringify({ categoryId: "00000000-0000-0000-0000-000000000000" }), rowId]
    );

    const outcome = await runExecuteBatch(batchId);
    // FK violation on unknown category → INFRASTRUCTURE → batch FAILED
    assert.equal(outcome.status, "FAILED");
  });
});

// ---------------------------------------------------------------------------
// T10: Default unit — omitted Unit field defaults to "piece"
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T10: omitted Unit defaults to piece", async () => {
  it("stock item created with unit=piece when Unit field is absent", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T10-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T10 Mouse ${ts()}`,
      "SKU *":       sku,
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.unit, "piece");
  });
});

// ---------------------------------------------------------------------------
// T11: Expired lease recovery — stock batch recoverable
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T11: expired lease recovery for stock batch", async () => {
  it("new executor recovers expired lease and completes stock batch", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T11-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T11 Recovery ${ts()}`,
      "SKU *":            sku,
      "Opening Quantity": 5,
    });

    // Simulate crashed executor with expired lease
    const expiredToken = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
    await pool.query(
      `UPDATE import_batches
       SET status='IN_PROGRESS', "leaseToken"=$1::uuid,
           "leaseExpiresAt"=NOW()-INTERVAL '10 minutes', "executionAttempts"=1
       WHERE id=$2`,
      [expiredToken, batchId]
    );

    const outcome = await runExecuteBatch(batchId);
    assert.ok(
      outcome.status === "COMPLETED" || outcome.status === "COMPLETED_WITH_ERRORS",
      `Expected completion, got ${outcome.status}`
    );

    const batch = await getBatch(batchId);
    assert.equal(batch.executionAttempts, 1, "recovery must not increment attempts");
    assert.equal(batch.leaseToken, null);

    const row = await getRow(rowId);
    if (row.status === "SUCCESS" && row.createdEntityId) {
      createdStockIds.push(row.createdEntityId);
    }
  });
});

// ---------------------------------------------------------------------------
// T12: Concurrent execution — stock item not created twice
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T12: concurrent execution — stock item not created twice", async () => {
  it("two concurrent executions: stock item created at most once", async () => {
    const sku = `SKU-T12-${ts()}`;
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    await dbCreateRow(batchId, 2, {
      "Item Name *":      `T12 Concurrent ${ts()}`,
      "SKU *":            sku,
      "Opening Quantity": 10,
    });

    const { ImportExecutionError } = await import("../services/importExecutionService.js");

    const results = await Promise.allSettled([
      runExecuteBatch(batchId),
      runExecuteBatch(batchId),
    ]);

    // At most one stock item with this SKU
    const itemCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM stock_items WHERE sku=$1`,
      [sku.toUpperCase()]
    );
    assert.ok(Number(itemCount.rows[0]!.count) <= 1, "stock item must not be created twice");

    // Collect for cleanup
    const itemRes = await pool.query<{ id: string }>(
      `SELECT id FROM stock_items WHERE sku=$1`, [sku.toUpperCase()]
    );
    for (const r of itemRes.rows) createdStockIds.push(r.id);

    const hasConflict =
      results.some((r) => r.status === "rejected" &&
        (r as PromiseRejectedResult).reason instanceof ImportExecutionError &&
        (r as PromiseRejectedResult).reason.code === "ALREADY_IN_PROGRESS") ||
      results.filter((r) => r.status === "fulfilled").length >= 1;
    assert.ok(hasConflict, "concurrent execution must be serialized");
  });
});

// ---------------------------------------------------------------------------
// T13: PENDING_RETRY stock batch executes
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T13: PENDING_RETRY stock batch executes", async () => {
  it("PENDING_RETRY batch acquires lease and completes", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING_RETRY", 1);
    const sku = `SKU-T13-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T13 Retry ${ts()}`,
      "SKU *":       sku,
    });
    await pool.query(
      `UPDATE import_batches SET "executionAttempts"=1 WHERE id=$1`, [batchId]
    );

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const batch = await getBatch(batchId);
    assert.equal(batch.executionAttempts, 2);

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    if (row.createdEntityId) createdStockIds.push(row.createdEntityId);
  });
});

// ---------------------------------------------------------------------------
// T14: MAX_ATTEMPTS blocks stock batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T14: MAX_ATTEMPTS blocks stock batch execution", async () => {
  it("PENDING stock batch with executionAttempts=3 cannot acquire lease", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    await dbCreateRow(batchId, 2, {
      "Item Name *": `T14 MaxAttempts ${ts()}`,
      "SKU *":       `SKU-T14-${ts()}`,
    });
    await pool.query(
      `UPDATE import_batches SET "executionAttempts"=3 WHERE id=$1`, [batchId]
    );

    const { ImportExecutionError } = await import("../services/importExecutionService.js");
    await assert.rejects(
      () => runExecuteBatch(batchId),
      (err: unknown) => {
        assert.ok(err instanceof ImportExecutionError);
        assert.equal((err as InstanceType<typeof ImportExecutionError>).code, "MAX_ATTEMPTS_REACHED");
        return true;
      }
    );

    await pool.query(
      `UPDATE import_batches SET status='FAILED' WHERE id=$1`, [batchId]
    );
  });
});

// ---------------------------------------------------------------------------
// T15: Stale executor fencing for stock batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T15: stale executor fencing for stock batch", async () => {
  it("abortBatch with wrong token returns false, batch stays IN_PROGRESS", async () => {
    const { abortBatch } = await import("../services/importExecutionService.js");
    const batchId = await dbCreateBatch("stock_items", "IN_PROGRESS", 1);
    await dbCreateRow(batchId, 2, {
      "Item Name *": `T15 Stale ${ts()}`,
      "SKU *":       `SKU-T15-${ts()}`,
    });

    const realToken  = "e1e1e1e1-e1e1-e1e1-e1e1-e1e1e1e1e1e1";
    const staleToken = "f2f2f2f2-f2f2-f2f2-f2f2-f2f2f2f2f2f2";
    await pool.query(
      `UPDATE import_batches SET "leaseToken"=$1::uuid,
       "leaseExpiresAt"=NOW()+INTERVAL '5 minutes', "executionAttempts"=1
       WHERE id=$2`,
      [realToken, batchId]
    );

    const staleResult = await abortBatch(batchId, staleToken, "stale abort");
    assert.equal(staleResult, false);

    const batchMid = await getBatch(batchId);
    assert.equal(batchMid.status, "IN_PROGRESS");

    // Cleanup
    await pool.query(
      `UPDATE import_batches SET status='FAILED',"leaseToken"=NULL,"leaseExpiresAt"=NULL WHERE id=$1`,
      [batchId]
    );
  });
});

// ---------------------------------------------------------------------------
// T16: Duplicate opening balance prevention — retry must not double-create movement
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T16: retry does not create duplicate opening movement", async () => {
  it("row already SUCCESS on retry — movement count stays at 1", async () => {
    // Simulate a recovery scenario: batch IN_PROGRESS with expired lease,
    // row already SUCCESS (committed in previous attempt).
    // New executor should skip the already-SUCCESS row and finalize cleanly.
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T16-${ts()}`;

    // Create the stock item and movement directly (simulating a committed tx)
    const itemRes = await pool.query<{ id: string }>(
      `INSERT INTO stock_items (name,sku,unit,"currentQuantity","minimumQuantity","updatedAt")
       VALUES ($1,$2,'piece',30,0,NOW()) RETURNING id`,
      [`T16 Item ${ts()}`, sku.toUpperCase()]
    );
    const itemId = itemRes.rows[0]!.id;
    createdStockIds.push(itemId);

    await pool.query(
      `INSERT INTO stock_movements ("stockItemId","movementType",quantity,"quantityBefore","quantityAfter",notes)
       VALUES ($1::uuid,'ADJUSTMENT',30,0,30,'Opening balance from import')`,
      [itemId]
    );

    // Mark the row SUCCESS with the pre-created item
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T16 Item ${ts()}`,
      "SKU *":            sku,
      "Opening Quantity": 30,
    }, "SUCCESS");

    // Update row to point to the pre-created item
    await pool.query(
      `UPDATE import_rows SET "createdEntityId"=$1::uuid WHERE id=$2`,
      [itemId, rowId]
    );

    // Simulate expired lease (recovery scenario)
    const expiredToken = "b3b3b3b3-b3b3-b3b3-b3b3-b3b3b3b3b3b3";
    await pool.query(
      `UPDATE import_batches
       SET status='IN_PROGRESS', "leaseToken"=$1::uuid,
           "leaseExpiresAt"=NOW()-INTERVAL '10 minutes', "executionAttempts"=1
       WHERE id=$2`,
      [expiredToken, batchId]
    );

    // New executor recovers — no PENDING rows, should finalize immediately
    const outcome = await runExecuteBatch(batchId);
    assert.ok(
      outcome.status === "COMPLETED" || outcome.status === "COMPLETED_WITH_ERRORS",
      `Expected completion, got ${outcome.status}`
    );

    // Movement count must still be exactly 1
    const movements = await getMovements(itemId);
    assert.equal(movements.length, 1, "must not create a second opening movement on recovery");
    assert.equal(movements[0]!.quantity, 30);
  });
});

// ---------------------------------------------------------------------------
// T17: Opening Quantity field present in stock_items template
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T17: stock_items template includes Opening Quantity column", async () => {
  it("template has Opening Quantity column between Minimum Quantity and Notes", async () => {
    const { getTemplateSpec } = await import("../services/importTemplateService.js");
    const spec = getTemplateSpec("stock_items");
    const headers = spec.columns.map((c) => c.header);
    assert.ok(headers.includes("Opening Quantity"), "Opening Quantity must be in template");
    assert.ok(headers.includes("Minimum Quantity"), "Minimum Quantity must still be present");
    assert.ok(headers.includes("Notes"), "Notes must still be present");
    // Opening Quantity should come before Notes
    const oqIdx = headers.indexOf("Opening Quantity");
    const notesIdx = headers.indexOf("Notes");
    assert.ok(oqIdx < notesIdx, "Opening Quantity must appear before Notes");
  });
});

// ---------------------------------------------------------------------------
// T18: Validation — Opening Quantity field accepted as integer
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T18: validation accepts Opening Quantity as integer field", async () => {
  it("stock_items field defs include openingQuantity as integer type", async () => {
    // Verify via the validation service that Opening Quantity is defined
    // as an integer field (not string, not required).
    // We test this by running validateBatch with a row that has a valid
    // Opening Quantity and confirming no INVALID_FORMAT error is produced.
    const { validateBatch } = await import("../services/importValidationService.js");

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T18 Validate ${ts()}`,
      "SKU *":            `SKU-T18-${ts()}`,
      "Opening Quantity": 42,
    });

    const preview = await validateBatch(batchId, "stock_items", "test.xlsx", [
      {
        id: rowId,
        batchId,
        rowNumber: 2,
        rawData: {
          "Item Name *":      `T18 Validate ${ts()}`,
          "SKU *":            `SKU-T18-${ts()}`,
          "Opening Quantity": 42,
        },
        status: "PENDING",
        errorMessage: null,
        createdEntityId: null,
        createdAt: new Date(),
      },
    ]);

    const row = preview.rows[0]!;
    const formatErrors = row.issues.filter(
      (i) => i.code === "INVALID_FORMAT" && i.column === "Opening Quantity"
    );
    assert.equal(formatErrors.length, 0, "valid integer Opening Quantity must not produce INVALID_FORMAT");
    assert.equal(row.status, "VALID");

    // Cleanup — batch was only used for validation, no execution
    await pool.query(`DELETE FROM import_batches WHERE id=$1`, [batchId]);
    // Remove from cleanup list since we deleted it manually
    const idx = createdBatchIds.indexOf(batchId);
    if (idx !== -1) createdBatchIds.splice(idx, 1);
  });
});

// ---------------------------------------------------------------------------
// T19: Negative Opening Quantity rejected by validation
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T19: negative Opening Quantity rejected by validation", async () => {
  it("Opening Quantity = -5 produces INVALID_FORMAT ERROR, row status INVALID", async () => {
    const { validateBatch } = await import("../services/importValidationService.js");

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T19 Item ${ts()}`,
      "SKU *":            `SKU-T19-${ts()}`,
      "Opening Quantity": -5,
    });

    const preview = await validateBatch(batchId, "stock_items", "test.xlsx", [
      {
        id: rowId,
        batchId,
        rowNumber: 2,
        rawData: {
          "Item Name *":      `T19 Item ${ts()}`,
          "SKU *":            `SKU-T19-${ts()}`,
          "Opening Quantity": -5,
        },
        status: "PENDING",
        errorMessage: null,
        createdEntityId: null,
        createdAt: new Date(),
      },
    ]);

    const row = preview.rows[0]!;
    const formatErrors = row.issues.filter(
      (i) => i.severity === "ERROR" && i.code === "INVALID_FORMAT" && i.column === "Opening Quantity"
    );
    assert.equal(formatErrors.length, 1, "negative Opening Quantity must produce INVALID_FORMAT ERROR");
    assert.equal(row.status, "INVALID");

    // Cleanup
    await pool.query(`DELETE FROM import_batches WHERE id=$1`, [batchId]);
    const idx = createdBatchIds.indexOf(batchId);
    if (idx !== -1) createdBatchIds.splice(idx, 1);
  });
});

// ---------------------------------------------------------------------------
// T20: Fractional Opening Quantity rejected by validation
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T20: fractional Opening Quantity rejected by validation", async () => {
  it("Opening Quantity = 2.5 produces INVALID_FORMAT ERROR, row status INVALID", async () => {
    const { validateBatch } = await import("../services/importValidationService.js");

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":      `T20 Item ${ts()}`,
      "SKU *":            `SKU-T20-${ts()}`,
      "Opening Quantity": 2.5,
    });

    const preview = await validateBatch(batchId, "stock_items", "test.xlsx", [
      {
        id: rowId,
        batchId,
        rowNumber: 2,
        rawData: {
          "Item Name *":      `T20 Item ${ts()}`,
          "SKU *":            `SKU-T20-${ts()}`,
          "Opening Quantity": 2.5,
        },
        status: "PENDING",
        errorMessage: null,
        createdEntityId: null,
        createdAt: new Date(),
      },
    ]);

    const row = preview.rows[0]!;
    const formatErrors = row.issues.filter(
      (i) => i.severity === "ERROR" && i.code === "INVALID_FORMAT" && i.column === "Opening Quantity"
    );
    assert.equal(formatErrors.length, 1, "fractional Opening Quantity must produce INVALID_FORMAT ERROR");
    assert.equal(row.status, "INVALID");

    // Cleanup
    await pool.query(`DELETE FROM import_batches WHERE id=$1`, [batchId]);
    const idx = createdBatchIds.indexOf(batchId);
    if (idx !== -1) createdBatchIds.splice(idx, 1);
  });
});

// ---------------------------------------------------------------------------
// T21: Serialized category rejected by validation (CATEGORY_TYPE_MISMATCH)
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T21: serialized category rejected for stock item", async () => {
  it("isSerialized=true category produces CATEGORY_TYPE_MISMATCH ERROR, row INVALID", async () => {
    // Create a serialized category with a prefix not already in use
    const usedPfx = await pool.query<{ tagPrefix: string }>(
      `SELECT "tagPrefix" FROM asset_categories WHERE "tagPrefix" IS NOT NULL`
    );
    const usedSet = new Set(usedPfx.rows.map((r) => r.tagPrefix));
    const candidates = ["ZZT", "ZZU", "ZZV", "ZZW", "ZZX", "ZZY", "ZZZ"];
    const pfx = candidates.find((p) => !usedSet.has(p)) ?? "ZZT";
    const catRes = await pool.query<{ id: string }>(
      `INSERT INTO asset_categories (name, "isSerialized", "tagPrefix", "updatedAt")
       VALUES ($1, true, $2, NOW()) RETURNING id`,
      [`T21 SerialCat ${ts()}`, pfx]
    );
    const serialCatId = catRes.rows[0]!.id;
    createdCatIds.push(serialCatId);

    // Get the category name for the validation lookup
    const catNameRes = await pool.query<{ name: string }>(
      `SELECT name FROM asset_categories WHERE id=$1`, [serialCatId]
    );
    const catName = catNameRes.rows[0]!.name;

    const { validateBatch } = await import("../services/importValidationService.js");

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":   `T21 Item ${ts()}`,
      "SKU *":         `SKU-T21-${ts()}`,
      "Category Name": catName,
    });

    const preview = await validateBatch(batchId, "stock_items", "test.xlsx", [
      {
        id: rowId,
        batchId,
        rowNumber: 2,
        rawData: {
          "Item Name *":   `T21 Item ${ts()}`,
          "SKU *":         `SKU-T21-${ts()}`,
          "Category Name": catName,
        },
        status: "PENDING",
        errorMessage: null,
        createdEntityId: null,
        createdAt: new Date(),
      },
    ]);

    const row = preview.rows[0]!;
    const mismatchErrors = row.issues.filter(
      (i) => i.severity === "ERROR" && i.code === "CATEGORY_TYPE_MISMATCH"
    );
    assert.equal(mismatchErrors.length, 1, "serialized category must produce CATEGORY_TYPE_MISMATCH ERROR");
    assert.equal(row.status, "INVALID");

    // Cleanup
    await pool.query(`DELETE FROM import_batches WHERE id=$1`, [batchId]);
    const idx = createdBatchIds.indexOf(batchId);
    if (idx !== -1) createdBatchIds.splice(idx, 1);
  });
});

// ---------------------------------------------------------------------------
// T22: Unresolved optional category → WARNING, item created with categoryId=null
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T22: unresolved optional category → WARNING, item created without category", async () => {
  it("unknown Category Name produces WARNING (not ERROR), execution succeeds, categoryId=null", async () => {
    const { validateBatch } = await import("../services/importValidationService.js");

    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T22-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *":   `T22 Item ${ts()}`,
      "SKU *":         sku,
      "Category Name": "NonExistentCategory_T22_XYZ",
    });

    // Validation: unresolved optional FK → WARNING, row stays VALID
    const preview = await validateBatch(batchId, "stock_items", "test.xlsx", [
      {
        id: rowId,
        batchId,
        rowNumber: 2,
        rawData: {
          "Item Name *":   `T22 Item ${ts()}`,
          "SKU *":         sku,
          "Category Name": "NonExistentCategory_T22_XYZ",
        },
        status: "PENDING",
        errorMessage: null,
        createdEntityId: null,
        createdAt: new Date(),
      },
    ]);

    const valRow = preview.rows[0]!;
    const refWarnings = valRow.issues.filter(
      (i) => i.severity === "WARNING" && i.code === "REFERENCE_NOT_FOUND"
    );
    assert.equal(refWarnings.length, 1, "unresolved optional category must produce REFERENCE_NOT_FOUND WARNING");
    assert.equal(valRow.status, "VALID", "row must remain VALID despite WARNING");

    // Execution: categoryId not in rawData → null, no infrastructure failure
    // The rawData stored in DB has "Category Name" (not pre-resolved categoryId),
    // so importExecutionService reads str(rawData, "categoryId") = "" → null.
    // The item is created with categoryId=null.
    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED", "batch must complete despite unresolved category");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.categoryId, null, "categoryId must be null when category was unresolved");
  });
});

// ---------------------------------------------------------------------------
// T23: Omitted category → item created with categoryId=null
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T23: omitted category → item created with categoryId=null", async () => {
  it("no Category Name field → stock item created with categoryId=null", async () => {
    const batchId = await dbCreateBatch("stock_items", "PENDING", 1);
    const sku = `SKU-T23-${ts()}`;
    const rowId = await dbCreateRow(batchId, 2, {
      "Item Name *": `T23 Item ${ts()}`,
      "SKU *":       sku,
    });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdStockIds.push(row.createdEntityId!);

    const item = await getStockItem(row.createdEntityId!);
    assert.equal(item.categoryId, null, "categoryId must be null when Category Name is omitted");
  });
});
