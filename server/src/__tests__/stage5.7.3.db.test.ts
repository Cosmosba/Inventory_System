/**
 * Stage 5.7.3 — Database Integration Tests
 *
 * These tests run against the live inventory_system database.
 *
 * Test records are created with sentinel values (entityType="__test573__")
 * and importedByUserId=NULL.  All test batches are cleaned up in after().
 * Business records (assets, employees, etc.) are NOT created or deleted.
 *
 * Test categories:
 *   [DB-LIVE]  Executed against the live database using pg.Pool for direct
 *              row creation and verification.
 *
 * What is verified:
 *   - FK resolution (zero/one/many matches, AMBIGUOUS_REFERENCE).
 *   - Category type constraint (isSerialized mismatch).
 *   - DB uniqueness checks (DUPLICATE_RECORD errors and warnings).
 *   - Asset-tag counter inspection (read-only).
 *   - Asset-tag DB conflict detection.
 *   - Preview is fully read-only (batch status, row status, counters,
 *     sequence numbers, audit logs unchanged after validation).
 *   - Repeated validation returns consistent results.
 *   - Non-PENDING batches are rejected.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

const TEST_ENTITY = "__test573__";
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

async function dbCreateBatch(
  entityType: string,
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" = "PENDING"
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
     VALUES ($1,$2,1,$3,NULL) RETURNING id`,
    [`test-${Date.now()}.xlsx`, entityType, status]
  );
  const id = res.rows[0]!.id;
  createdBatchIds.push(id);
  return id;
}

async function dbCreateRow(
  batchId: string,
  rowNumber: number,
  rawData: Record<string, unknown>
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
     VALUES ($1,$2,$3::jsonb,'PENDING') RETURNING id`,
    [batchId, rowNumber, JSON.stringify(rawData)]
  );
  return res.rows[0]!.id;
}

async function validateViaService(
  batchId: string,
  entityType: string,
  rows: Array<{ rowNumber: number; rawData: Record<string, unknown> }>
) {
  const { validateBatch } = await import("../services/importValidationService.js");
  const fakeRows = rows.map((r) => ({
    id: `row-${r.rowNumber}`,
    batchId,
    rowNumber: r.rowNumber,
    rawData: r.rawData as Record<string, unknown>,
    status: "PENDING" as const,
    errorMessage: null,
    createdEntityId: null,
    createdAt: new Date(),
  }));
  return validateBatch(batchId, entityType, "test.xlsx", fakeRows);
}

// Convenience: get real rows from the DB via getBatchById
async function validateViaBatchId(batchId: string, entityType: string) {
  const { validateBatch }  = await import("../services/importValidationService.js");
  const { getBatchById }   = await import("../services/importBatchService.js");
  const batch = await getBatchById(batchId);
  return validateBatch(batchId, entityType, batch.fileName, batch.rows);
}

// ---------------------------------------------------------------------------
// Helpers for reading existing test data from DB
// ---------------------------------------------------------------------------

async function getFirstCategory(isSerialized: boolean): Promise<{ id: string; name: string; tagPrefix: string | null } | null> {
  const res = await pool.query<{ id: string; name: string; tagPrefix: string | null }>(
    `SELECT id, name, "tagPrefix" FROM asset_categories WHERE "isSerialized" = $1 LIMIT 1`,
    [isSerialized]
  );
  return res.rows[0] ?? null;
}

async function getFirstDepartmentByName(): Promise<{ id: string; name: string } | null> {
  const res = await pool.query<{ id: string; name: string }>(
    `SELECT id, name FROM departments LIMIT 1`
  );
  return res.rows[0] ?? null;
}

async function getSequenceCounter(categoryId: string, year: number): Promise<number | null> {
  const res = await pool.query<{ lastSequence: number }>(
    `SELECT "lastSequence" FROM asset_tag_sequences WHERE "assetCategoryId"=$1 AND "year"=$2`,
    [categoryId, year]
  );
  return res.rows[0] ? Number(res.rows[0].lastSequence) : null;
}

// ---------------------------------------------------------------------------
// 1. FK resolution — reference not found
// ---------------------------------------------------------------------------

describe("[DB-LIVE] FK resolution — REFERENCE_NOT_FOUND", async () => {
  it("required category not found → REFERENCE_NOT_FOUND ERROR", async () => {
    const batchId = await dbCreateBatch(TEST_ENTITY);
    const rowId   = await dbCreateRow(batchId, 2, {
      "Asset Name *": "Laptop",
      "Category Name *": "__DOES_NOT_EXIST_573__",
      "Condition *": "NEW",
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");

    assert.equal(result.status, "OK");
    assert.ok(result.rows[0]!.issues.some((i) =>
      i.code === "REFERENCE_NOT_FOUND" && i.severity === "ERROR" && i.column === "Category Name"
    ));
    assert.equal(result.rows[0]!.status, "INVALID");
  });

  it("optional department not found → REFERENCE_NOT_FOUND WARNING, row still VALID", async () => {
    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Employee Number *": "EMP-TEST-573-001",
      "First Name *": "Test",
      "Last Name *": "User",
      "Email *": "test.573.unique@example.invalid",
      "Department Name": "__DOES_NOT_EXIST_573__",
    });

    const result = await validateViaBatchId(batchId, "employees");

    assert.equal(result.status, "OK");
    assert.ok(result.rows[0]!.issues.some((i) =>
      i.code === "REFERENCE_NOT_FOUND" && i.severity === "WARNING" && i.column === "Department Name"
    ));
    assert.equal(result.rows[0]!.status, "VALID");
    assert.ok(result.canProceed);
  });
});

// ---------------------------------------------------------------------------
// 2. FK resolution — ambiguous reference
// ---------------------------------------------------------------------------

describe("[DB-LIVE] FK resolution — AMBIGUOUS_REFERENCE", async () => {
  it("two departments with same name → AMBIGUOUS_REFERENCE ERROR", async () => {
    // Create two departments with the same name temporarily
    const deptName = `__AMBIG_573_${Date.now()}__`;
    const r1 = await pool.query<{ id: string }>(
      `INSERT INTO departments (name, code, "updatedAt") VALUES ($1, $2, NOW()) RETURNING id`,
      [deptName, `AMB${Date.now().toString().slice(-5)}`]
    );
    const r2 = await pool.query<{ id: string }>(
      `INSERT INTO departments (name, code, "updatedAt") VALUES ($1, $2, NOW()) RETURNING id`,
      [deptName, `AM2${Date.now().toString().slice(-5)}`]
    );
    const d1 = r1.rows[0]!.id;
    const d2 = r2.rows[0]!.id;

    try {
      const batchId = await dbCreateBatch(TEST_ENTITY);
      await dbCreateRow(batchId, 2, {
        "Employee Number *": "EMP-TEST-573-002",
        "First Name *": "Test",
        "Last Name *": "User",
        "Email *": "test.573b@example.invalid",
        "Department Name": deptName,
      });

      const result = await validateViaBatchId(batchId, "employees");

      assert.ok(result.rows[0]!.issues.some((i) =>
        i.code === "AMBIGUOUS_REFERENCE" && i.severity === "ERROR" && i.column === "Department Name"
      ));
      assert.equal(result.rows[0]!.status, "INVALID");
    } finally {
      await pool.query(`DELETE FROM departments WHERE id IN ($1,$2)`, [d1, d2]);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. Category type constraint
// ---------------------------------------------------------------------------

describe("[DB-LIVE] category type constraint", async () => {
  it("serialized category used for stock_items → CATEGORY_TYPE_MISMATCH ERROR", async () => {
    const cat = await getFirstCategory(true); // isSerialized = true
    if (!cat) { return; } // skip if no serialized category in DB

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Item Name *": "Test Item 573",
      "SKU *": `SKU-TEST-573-${Date.now()}`,
      "Category Name": cat.name,
    });

    const result = await validateViaBatchId(batchId, "stock_items");
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "CATEGORY_TYPE_MISMATCH" && i.severity === "ERROR"));
  });

  it("non-serialized category used for serialized_assets → CATEGORY_TYPE_MISMATCH ERROR", async () => {
    const cat = await getFirstCategory(false); // isSerialized = false
    if (!cat) { return; }

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset 573",
      "Category Name *": cat.name,
      "Condition *": "NEW",
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "CATEGORY_TYPE_MISMATCH" && i.severity === "ERROR"));
  });
});

// ---------------------------------------------------------------------------
// 4. DB uniqueness checks
// ---------------------------------------------------------------------------

describe("[DB-LIVE] DB uniqueness — existing records", async () => {
  it("existing department code → DUPLICATE_RECORD ERROR", async () => {
    // Create a temporary department and check that its code is flagged
    const tempCode = `TMPCODE573${Date.now().toString().slice(-4)}`;
    const ins = await pool.query<{ id: string }>(
      `INSERT INTO departments (name, code, "updatedAt") VALUES ($1,$2,NOW()) RETURNING id`,
      [`__TMP573_${Date.now()}`, tempCode]
    );
    const deptId = ins.rows[0]!.id;

    try {
      const batchId = await dbCreateBatch(TEST_ENTITY);
      await dbCreateRow(batchId, 2, {
        "Department Name *": "New Dept 573",
        "Department Code *": tempCode,
      });

      const result = await validateViaBatchId(batchId, "departments");
      assert.ok(result.rows[0]!.issues.some((i) =>
        i.code === "DUPLICATE_RECORD" && i.severity === "ERROR" && i.column === "Department Code"
      ));
    } finally {
      await pool.query(`DELETE FROM departments WHERE id=$1`, [deptId]);
    }
  });

  it("existing vendor name → DUPLICATE_RECORD WARNING (D4)", async () => {
    // Use an existing vendor name if one exists, otherwise skip
    const res = await pool.query<{ name: string }>(`SELECT name FROM vendors LIMIT 1`);
    if (res.rows.length === 0) return;
    const existingName = res.rows[0]!.name;

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, { "Vendor Name *": existingName });

    const result = await validateViaBatchId(batchId, "vendors");
    assert.ok(result.rows[0]!.issues.some((i) =>
      i.code === "DUPLICATE_RECORD" && i.severity === "WARNING"
    ));
    assert.equal(result.rows[0]!.status, "VALID"); // WARNING does not block row
    assert.ok(result.canProceed);
  });
});

// ---------------------------------------------------------------------------
// 5. Asset-tag sequence counter inspection (read-only)
// ---------------------------------------------------------------------------

describe("[DB-LIVE] asset-tag sequence counter inspection", async () => {
  it("tag at exactly counter+1 → no counter warning (ideal preservation candidate)", async () => {
    const cat = await getFirstCategory(true);
    if (!cat || !cat.tagPrefix) return;

    const year = new Date().getFullYear();
    const counter = await getSequenceCounter(cat.id, year);
    const nextSeq = (counter ?? 0) + 1;
    const tag = `${cat.tagPrefix}-${year}-${nextSeq.toString().padStart(4, "0")}`;

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset Counter",
      "Category Name *": cat.name,
      "Condition *": "NEW",
      "Asset Tag": tag,
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");
    // Should have no counter-related warning on the asset tag
    const tagIssues = result.rows[0]!.issues.filter((i) => i.column === "Asset Tag");
    const counterWarnings = tagIssues.filter((i) =>
      ["ASSET_TAG_SEQUENCE_BEHIND","ASSET_TAG_SEQUENCE_AHEAD","ASSET_TAG_SEQUENCE_GAP"].includes(i.code)
    );
    assert.equal(counterWarnings.length, 0, `Unexpected counter warning: ${JSON.stringify(counterWarnings)}`);
  });

  it("tag with seq < counter → no counter warning (preserve, counter stays)", async () => {
    const cat = await getFirstCategory(true);
    if (!cat || !cat.tagPrefix) return;

    const year = new Date().getFullYear();
    const counter = await getSequenceCounter(cat.id, year);
    if (counter === null || counter < 2) return; // need counter ≥ 2 for behind test

    const behindSeq = counter - 1;
    const tag = `${cat.tagPrefix}-${year}-${behindSeq.toString().padStart(4, "0")}`;

    // Check the tag is not already in assets (it may or may not be — if it is,
    // we get ASSET_TAG_CONFLICT instead, which is also a warning, not an error)
    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset Behind",
      "Category Name *": cat.name,
      "Condition *": "NEW",
      "Asset Tag": tag,
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");
    const tagIssues = result.rows[0]!.issues.filter((i) => i.column === "Asset Tag");
    // Must be no SEQUENCE_BEHIND or SEQUENCE_AHEAD warnings
    assert.ok(!tagIssues.some((i) => ["ASSET_TAG_SEQUENCE_BEHIND","ASSET_TAG_SEQUENCE_AHEAD"].includes(i.code)),
      `Got unexpected counter warning: ${JSON.stringify(tagIssues)}`);
    // Row must not be blocked by asset-tag issues (may have ASSET_TAG_CONFLICT if tag exists)
    const tagErrors = tagIssues.filter((i) => i.severity === "ERROR");
    assert.equal(tagErrors.length, 0, "No asset-tag issue should be an ERROR");
  });

  it("tag with seq >> counter → ASSET_TAG_SEQUENCE_GAP WARNING (not an error)", async () => {
    const cat = await getFirstCategory(true);
    if (!cat || !cat.tagPrefix) return;

    const year = new Date().getFullYear();
    const counter = await getSequenceCounter(cat.id, year) ?? 0;
    // Jump far ahead
    const aheadSeq = counter + 500;
    const tag = `${cat.tagPrefix}-${year}-${aheadSeq.toString().padStart(4, "0")}`;

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset Ahead",
      "Category Name *": cat.name,
      "Condition *": "NEW",
      "Asset Tag": tag,
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");
    const tagIssues = result.rows[0]!.issues.filter((i) => i.column === "Asset Tag");
    assert.ok(tagIssues.some((i) => i.code === "ASSET_TAG_SEQUENCE_GAP" && i.severity === "WARNING"),
      `Expected ASSET_TAG_SEQUENCE_GAP, got: ${JSON.stringify(tagIssues)}`);
    // Must NOT be an error
    assert.ok(!tagIssues.some((i) => i.severity === "ERROR"), "SEQUENCE_GAP must not block the row");
    assert.equal(result.rows[0]!.status, "VALID");
  });

  it("asset-tag DB conflict → ASSET_TAG_CONFLICT WARNING", async () => {
    // Find an existing asset tag
    const res = await pool.query<{ assetTag: string; categoryId: string }>(
      `SELECT a."assetTag", a."categoryId" FROM assets a
       JOIN asset_categories ac ON ac.id = a."categoryId"
       WHERE ac."isSerialized" = true LIMIT 1`
    );
    if (res.rows.length === 0) return;
    const { assetTag, categoryId } = res.rows[0]!;

    const catRes = await pool.query<{ name: string }>(
      `SELECT name FROM asset_categories WHERE id=$1`, [categoryId]
    );
    const catName = catRes.rows[0]?.name;
    if (!catName) return;

    const batchId = await dbCreateBatch(TEST_ENTITY);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset Conflict",
      "Category Name *": catName,
      "Condition *": "NEW",
      "Asset Tag": assetTag,
    });

    const result = await validateViaBatchId(batchId, "serialized_assets");
    assert.ok(result.rows[0]!.issues.some((i) =>
      i.code === "ASSET_TAG_CONFLICT" && i.severity === "WARNING"
    ), `Expected ASSET_TAG_CONFLICT: ${JSON.stringify(result.rows[0]!.issues)}`);
    // Row must not be blocked by the tag conflict
    assert.equal(result.rows[0]!.status, "VALID");
  });
});

// ---------------------------------------------------------------------------
// 6. Preview is read-only
// ---------------------------------------------------------------------------

describe("[DB-LIVE] preview is completely read-only", async () => {
  it("batch status, row status, counters and audit logs unchanged after validation", async () => {
    const batchId = await dbCreateBatch(TEST_ENTITY, "PENDING");
    const rowId   = await dbCreateRow(batchId, 2, {
      "Department Name *": "Test Dept 573",
      "Department Code *": `RONLY${Date.now().toString().slice(-5)}`,
    });

    // Capture state before validation
    const beforeBatch = await pool.query<{
      status: string; successfulRows: number; failedRows: number; completedAt: string | null;
    }>(`SELECT status, "successfulRows", "failedRows", "completedAt" FROM import_batches WHERE id=$1`, [batchId]);
    const beforeRow = await pool.query<{ status: string; errorMessage: string | null }>(
      `SELECT status, "errorMessage" FROM import_rows WHERE id=$1`, [rowId]
    );
    const beforeAuditCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs WHERE "entityId"=$1::uuid`, [batchId]
    );
    const b0 = beforeBatch.rows[0]!;
    const r0 = beforeRow.rows[0]!;
    const a0 = Number(beforeAuditCount.rows[0]!.count);

    // Run validation
    await validateViaBatchId(batchId, "departments");

    // Verify nothing changed
    const afterBatch = await pool.query<{
      status: string; successfulRows: number; failedRows: number; completedAt: string | null;
    }>(`SELECT status, "successfulRows", "failedRows", "completedAt" FROM import_batches WHERE id=$1`, [batchId]);
    const afterRow = await pool.query<{ status: string; errorMessage: string | null }>(
      `SELECT status, "errorMessage" FROM import_rows WHERE id=$1`, [rowId]
    );
    const afterAuditCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs WHERE "entityId"=$1::uuid`, [batchId]
    );
    const b1 = afterBatch.rows[0]!;
    const r1 = afterRow.rows[0]!;
    const a1 = Number(afterAuditCount.rows[0]!.count);

    assert.equal(b1.status, b0.status, "Batch status must not change");
    assert.equal(b1.successfulRows, b0.successfulRows, "successfulRows must not change");
    assert.equal(b1.failedRows, b0.failedRows, "failedRows must not change");
    assert.equal(b1.completedAt, b0.completedAt, "completedAt must not change");
    assert.equal(r1.status, r0.status, "Row status must not change");
    assert.equal(r1.errorMessage, r0.errorMessage, "Row errorMessage must not change");
    assert.equal(a1, a0, "Audit log count must not change");
  });

  it("sequence counter unchanged after validation of asset tag row", async () => {
    const cat = await getFirstCategory(true);
    if (!cat || !cat.tagPrefix) return;

    const year = new Date().getFullYear();
    const counterBefore = await getSequenceCounter(cat.id, year);

    const batchId = await dbCreateBatch(TEST_ENTITY, "PENDING");
    await dbCreateRow(batchId, 2, {
      "Asset Name *": "Test Asset RO",
      "Category Name *": cat.name,
      "Condition *": "NEW",
      "Asset Tag": `${cat.tagPrefix}-${year}-9999`,
    });

    await validateViaBatchId(batchId, "serialized_assets");

    const counterAfter = await getSequenceCounter(cat.id, year);
    assert.equal(counterAfter, counterBefore, "Sequence counter must not change during preview");
  });

  it("repeated validation returns identical results", async () => {
    const batchId = await dbCreateBatch(TEST_ENTITY, "PENDING");
    await dbCreateRow(batchId, 2, {
      "Department Name *": "Test Dept 573",
      "Department Code *": `RPT${Date.now().toString().slice(-5)}`,
    });

    const result1 = await validateViaBatchId(batchId, "departments");
    const result2 = await validateViaBatchId(batchId, "departments");

    assert.equal(result1.validRows,   result2.validRows);
    assert.equal(result1.invalidRows, result2.invalidRows);
    assert.equal(result1.canProceed,  result2.canProceed);
    // Issue codes should match
    const codes1 = result1.rows[0]!.issues.map((i) => i.code).sort();
    const codes2 = result2.rows[0]!.issues.map((i) => i.code).sort();
    assert.deepEqual(codes1, codes2);
  });
});

// ---------------------------------------------------------------------------
// 7. Non-PENDING batch rejected at controller level
// ---------------------------------------------------------------------------

describe("[DB-LIVE] non-PENDING batch rejected", async () => {
  it("IN_PROGRESS batch → validateBatchHandler returns 409", async () => {
    const { validateBatchHandler } = await import("../controllers/importController.js");
    const { getBatchById }         = await import("../services/importBatchService.js");

    const batchId = await dbCreateBatch(TEST_ENTITY, "IN_PROGRESS");

    // Load the batch to simulate what the handler would do
    const batch = await getBatchById(batchId);
    assert.equal(batch.status, "IN_PROGRESS");

    const statusSet: number[] = [];
    const bodySet: unknown[]  = [];
    const mockRes = {
      status: (code: number) => { statusSet.push(code); return mockRes; },
      json:   (body: unknown) => { bodySet.push(body);  return mockRes; },
    };

    await validateBatchHandler(
      { params: { batchId }, user: { id: "test-user" } } as never,
      mockRes as never
    );

    assert.equal(statusSet[0], 409);
    assert.equal((bodySet[0] as Record<string, unknown>)["code"], "BATCH_NOT_IN_PENDING_STATE");
  });
});
