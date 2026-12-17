/**
 * Stage 5.7.5 — Serialized Asset Import Integration Tests
 *
 * Tests run against the live inventory_system database using node:test,
 * node:assert/strict, and direct pg.Pool (established convention).
 *
 * rawData keys for serialized_assets execution:
 *   "Asset Name *"               → name
 *   "categoryId"                 → pre-resolved category UUID
 *   "Manufacturer Serial Number" → serialNumber
 *   "Manufacturer"               → manufacturer
 *   "Model"                      → model
 *   "Condition *"                → condition (NEW/GOOD/FAIR/POOR/DAMAGED)
 *   "Purchase Date"              → purchaseDate (YYYY-MM-DD)
 *   "Purchase Cost"              → purchaseCost
 *   "Warranty Expiry Date"       → warrantyExpiryDate
 *   "departmentId"               → pre-resolved department UUID
 *   "locationId"                 → pre-resolved location UUID
 *   "assigneeId"                 → pre-resolved employee UUID
 *   "Notes"                      → notes
 *   "Asset Tag"                  → supplied tag; preserved when resolvedData.preservedAssetTag
 *                                  confirms it (F-6 — replaces the unwired "_preservedAssetTag" hook)
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

let pool: Pool;
const createdAssetIds:    string[] = [];
const createdCatIds:      string[] = [];
const createdDeptIds:     string[] = [];
const createdLocIds:      string[] = [];
const createdEmpIds:      string[] = [];
const createdBatchIds:    string[] = [];

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  if (createdAssetIds.length > 0)
    await pool.query(`DELETE FROM assets WHERE id = ANY($1::uuid[])`, [createdAssetIds]);
  if (createdEmpIds.length > 0)
    await pool.query(`DELETE FROM employees WHERE id = ANY($1::uuid[])`, [createdEmpIds]);
  if (createdLocIds.length > 0)
    await pool.query(`DELETE FROM locations WHERE id = ANY($1::uuid[])`, [createdLocIds]);
  if (createdDeptIds.length > 0)
    await pool.query(`DELETE FROM departments WHERE id = ANY($1::uuid[])`, [createdDeptIds]);
  if (createdCatIds.length > 0) {
    // Delete tag sequences before categories (FK: asset_tag_sequences_assetCategoryId_fkey)
    await pool.query(`DELETE FROM asset_tag_sequences WHERE "assetCategoryId" = ANY($1::uuid[])`, [createdCatIds]);
    await pool.query(`DELETE FROM asset_categories WHERE id = ANY($1::uuid[])`, [createdCatIds]);
  }
  if (createdBatchIds.length > 0)
    await pool.query(`DELETE FROM import_batches WHERE id = ANY($1::uuid[])`, [createdBatchIds]);
  await pool.end();
});

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

// Unique prefix strategy: query the DB for all existing 3-letter prefixes
// used by TestCat575 categories, then pick the first unused AAA–ZZZ slot.
// This is collision-proof regardless of how many prior runs left stale data.
let _prefixPool: string[] | null = null;
let _prefixIdx = 0;

async function ensurePrefixPool(): Promise<void> {
  if (_prefixPool !== null) return;
  const res = await pool.query<{ tagPrefix: string }>(
    `SELECT "tagPrefix" FROM asset_categories WHERE "tagPrefix" IS NOT NULL`
  );
  const used = new Set(res.rows.map((r) => r.tagPrefix));
  _prefixPool = [];
  outer: for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      for (let c = 0; c < 26; c++) {
        const p =
          String.fromCharCode(65 + a) +
          String.fromCharCode(65 + b) +
          String.fromCharCode(65 + c);
        if (!used.has(p)) _prefixPool.push(p);
        if (_prefixPool.length >= 200) break outer;
      }
    }
  }
}

async function uniquePrefix(): Promise<string> {
  await ensurePrefixPool();
  const p = _prefixPool![_prefixIdx];
  if (!p) throw new Error("uniquePrefix: pool exhausted — too many stale test categories in DB");
  _prefixIdx++;
  return p;
}

async function dbCreateCategory(name?: string): Promise<{ id: string; prefix: string }> {
  const p = await uniquePrefix();
  const catName = name ?? `TestCat575 ${p} ${Date.now()}`;
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "tagPrefix", "isSerialized", "updatedAt")
     VALUES ($1, $2, true, NOW()) RETURNING id`,
    [catName, p]
  );
  const id = res.rows[0]!.id;
  createdCatIds.push(id);
  return { id, prefix: p };
}

async function dbCreateDept(code: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO departments (name, code, "updatedAt")
     VALUES ($1, $2, NOW()) RETURNING id`,
    [`TestDept575 ${code}`, code]
  );
  const id = res.rows[0]!.id;
  createdDeptIds.push(id);
  return id;
}

async function dbCreateLoc(name: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO locations (name, "updatedAt") VALUES ($1, NOW()) RETURNING id`,
    [name]
  );
  const id = res.rows[0]!.id;
  createdLocIds.push(id);
  return id;
}

async function dbCreateEmp(empNum: string, email: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO employees ("employeeNumber","firstName","lastName","email","status","updatedAt")
     VALUES ($1,'T575','Emp',$2,'ACTIVE',NOW()) RETURNING id`,
    [empNum, email]
  );
  const id = res.rows[0]!.id;
  createdEmpIds.push(id);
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
    [`test575-${Date.now()}.xlsx`, entityType, totalRows, status]
  );
  const id = res.rows[0]!.id;
  createdBatchIds.push(id);
  return id;
}

async function dbCreateRow(
  batchId: string,
  rowNumber: number,
  rawData: Record<string, unknown>,
  status = "PENDING",
  resolvedData: Record<string, unknown> | null = {}
): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
     VALUES ($1,$2,$3::jsonb,$4::jsonb,$5) RETURNING id`,
    [batchId, rowNumber, JSON.stringify(rawData), resolvedData === null ? null : JSON.stringify(resolvedData), status]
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

async function getAsset(assetId: string) {
  const res = await pool.query<{
    assetTag: string; serialNumber: string | null; name: string;
    categoryId: string; condition: string; status: string;
    currentDepartmentId: string | null; currentLocationId: string | null;
    currentAssigneeId: string | null; notes: string | null;
  }>(
    `SELECT "assetTag","serialNumber",name,"categoryId",condition,status,
            "currentDepartmentId","currentLocationId","currentAssigneeId",notes
     FROM assets WHERE id=$1`,
    [assetId]
  );
  return res.rows[0]!;
}

async function runExecuteBatch(batchId: string) {
  const { executeBatch } = await import("../services/importExecutionService.js");
  return executeBatch(batchId, null);
}

function ts() { return Date.now().toString().slice(-6); }

// ---------------------------------------------------------------------------
// T01: Successful single asset import — tag generated, audit written
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T01: successful single asset import", async () => {
  it("creates asset, audit log, marks row SUCCESS, increments counter", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T01 Laptop ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId });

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

    const asset = await getAsset(row.createdEntityId!);
    assert.ok(asset.assetTag, "assetTag must be set");
    assert.equal(asset.categoryId, catId);
    assert.equal(asset.condition, "NEW");
    assert.equal(asset.status, "AVAILABLE");
    createdAssetIds.push(row.createdEntityId!);

    // Verify audit log
    const audit = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs
       WHERE "entityId"=$1::uuid AND action='REGISTER_ASSET'`,
      [row.createdEntityId]
    );
    assert.equal(Number(audit.rows[0]!.count), 1);
  });
});

// ---------------------------------------------------------------------------
// T02: Asset tag format — PREFIX-YEAR-SEQ
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T02: asset tag format is PREFIX-YEAR-SEQ", async () => {
  it("generated tag matches expected format", async () => {
    const { id: catId, prefix } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T02 Server ${ts()}`,
      "Condition *":  "GOOD",
    }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    const year = new Date().getFullYear();
    const tagRegex = new RegExp(`^${prefix}-${year}-\\d{4,}$`);
    assert.ok(tagRegex.test(asset.assetTag), `Tag "${asset.assetTag}" must match ${tagRegex}`);
  });
});

// ---------------------------------------------------------------------------
// T03: Multiple assets in one batch — all succeed
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T03: multiple assets in one batch", async () => {
  it("3 assets created, batch COMPLETED, counters correct", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 3);
    const row1Id = await dbCreateRow(batchId, 2, { "Asset Name *": `T03 A ${ts()}`, "Condition *": "NEW" },  "PENDING", { categoryId: catId });
    const row2Id = await dbCreateRow(batchId, 3, { "Asset Name *": `T03 B ${ts()}`, "Condition *": "GOOD" }, "PENDING", { categoryId: catId });
    const row3Id = await dbCreateRow(batchId, 4, { "Asset Name *": `T03 C ${ts()}`, "Condition *": "FAIR" }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const batch = await getBatch(batchId);
    assert.equal(batch.successfulRows, 3);
    assert.equal(batch.failedRows, 0);

    for (const rowId of [row1Id, row2Id, row3Id]) {
      const row = await getRow(rowId);
      assert.equal(row.status, "SUCCESS");
      assert.ok(row.createdEntityId);
      createdAssetIds.push(row.createdEntityId!);
    }

    // All tags must be unique
    const tags = await Promise.all(
      [row1Id, row2Id, row3Id].map(async (id) => {
        const r = await getRow(id);
        return (await getAsset(r.createdEntityId!)).assetTag;
      })
    );
    assert.equal(new Set(tags).size, 3, "All asset tags must be unique");
  });
});

// ---------------------------------------------------------------------------
// T04: Duplicate serial number — domain conflict → row FAILED
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T04: duplicate serial number → row FAILED", async () => {
  it("P2002 on assets_serialNumber_key → DOMAIN_CONFLICT → COMPLETED_WITH_ERRORS", async () => {
    const { id: catId } = await dbCreateCategory();
    const sn = `SN-T04-${ts()}`;

    // Pre-create asset with this serial number
    const preRes = await pool.query<{ id: string }>(
      `INSERT INTO assets ("assetTag","serialNumber",name,"categoryId",condition,status,"updatedAt")
       VALUES ($1,$2,$3,$4::uuid,'NEW','AVAILABLE',NOW()) RETURNING id`,
      [`T4PRE-${ts()}`, sn, `T04 Pre ${ts()}`, catId]
    );
    createdAssetIds.push(preRes.rows[0]!.id);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *":               `T04 Dup ${ts()}`,
      "Condition *":                "NEW",
      "Manufacturer Serial Number": sn,
    }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED_WITH_ERRORS");

    const row = await getRow(rowId);
    assert.equal(row.status, "FAILED");
    assert.ok(row.errorMessage, "errorMessage must be set");
    assert.ok(
      row.errorMessage!.includes("assets_serialNumber_key"),
      `errorMessage must mention constraint, got: ${row.errorMessage}`
    );
    assert.equal(row.createdEntityId, null);

    const batch = await getBatch(batchId);
    assert.equal(batch.failedRows, 1);
    assert.equal(batch.successfulRows, 0);
  });
});

// ---------------------------------------------------------------------------
// T05: Preserved asset tag — valid tag in rawData is used
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T05: preserved asset tag is used when supplied", async () => {
  it("validated supplied Asset Tag → asset created with that exact tag", async () => {
    const { id: catId, prefix } = await dbCreateCategory();
    const year = new Date().getFullYear();
    const preservedTag = `${prefix}-${year}-0042`;

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *":       `T05 Preserved ${ts()}`,
      "Condition *":        "GOOD",
      "Asset Tag":          preservedTag,
    }, "PENDING", { categoryId: catId, preservedAssetTag: preservedTag });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.assetTag, preservedTag, "Asset must use the preserved tag");
  });
});

// ---------------------------------------------------------------------------
// T06: Department assignment — asset linked to department
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T06: asset import with department assignment", async () => {
  it("currentDepartmentId is set on created asset", async () => {
    const { id: catId } = await dbCreateCategory();
    const deptId = await dbCreateDept(`T6D${ts()}`);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T06 Server ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId, currentDepartmentId: deptId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.currentDepartmentId, deptId, "Department must be set");
    assert.equal(asset.currentAssigneeId, null, "No employee assignment");
  });
});

// ---------------------------------------------------------------------------
// T07: Location assignment
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T07: asset import with location assignment", async () => {
  it("currentLocationId is set on created asset", async () => {
    const { id: catId } = await dbCreateCategory();
    const locId = await dbCreateLoc(`T07 Location ${ts()}`);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T07 Printer ${ts()}`,
      "Condition *":  "GOOD",
    }, "PENDING", { categoryId: catId, currentLocationId: locId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.currentLocationId, locId, "Location must be set");
  });
});

// ---------------------------------------------------------------------------
// T08: Employee assignment (assigneeId)
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T08: asset import with employee assignment", async () => {
  it("currentAssigneeId is set on created asset", async () => {
    const { id: catId } = await dbCreateCategory();
    const empId  = await dbCreateEmp(`T8EMP${ts()}`, `t8.${ts()}@example.invalid`);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T08 Laptop ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId, assigneeId: empId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.currentAssigneeId, empId, "Assignee must be set");
  });
});

// ---------------------------------------------------------------------------
// T09: Server import — department ownership, no employee required
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T09: server import with department ownership only", async () => {
  it("server asset created with department, no assignee", async () => {
    const { id: catId } = await dbCreateCategory();
    const deptId = await dbCreateDept(`T9D${ts()}`);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T09 Server ${ts()}`,
      "Condition *":  "NEW",
      "Notes":        "Rack-mounted server",
    }, "PENDING", { categoryId: catId, currentDepartmentId: deptId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.currentDepartmentId, deptId);
    assert.equal(asset.currentAssigneeId, null, "Server must not require employee assignment");
    assert.equal(asset.notes, "Rack-mounted server");
  });
});

// ---------------------------------------------------------------------------
// T10: All optional fields — manufacturer, model, purchase info, warranty
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T10: asset import with all optional fields", async () => {
  it("all optional fields stored correctly", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *":               `T10 Full ${ts()}`,
      "Condition *":                "GOOD",
      "Manufacturer Serial Number": `SN-T10-${ts()}`,
      "Manufacturer":               "HP",
      "Model":                      "EliteBook 840",
      "Purchase Date":              "2024-03-15",
      "Purchase Cost":              "1250.00",
      "Warranty Expiry Date":       "2027-03-15",
      "Notes":                      "IT pool laptop",
    }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    const asset = await getAsset(row.createdEntityId!);
    assert.equal(asset.condition, "GOOD");
    assert.ok(asset.serialNumber?.startsWith("SN-T10-"));

    // Verify full fields via direct query
    const full = await pool.query<{
      manufacturer: string | null; model: string | null;
      purchaseDate: Date | null; purchaseCost: string | null;
      warrantyExpiryDate: Date | null;
    }>(
      `SELECT manufacturer, model, "purchaseDate", "purchaseCost", "warrantyExpiryDate"
       FROM assets WHERE id=$1`,
      [row.createdEntityId]
    );
    const f = full.rows[0]!;
    assert.equal(f.manufacturer, "HP");
    assert.equal(f.model, "EliteBook 840");
    assert.ok(f.purchaseDate instanceof Date);
    assert.ok(f.warrantyExpiryDate instanceof Date);
  });
});

// ---------------------------------------------------------------------------
// T11: Atomicity — asset + audit + row + counter in one transaction
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T11: atomicity — asset, audit, row, counter", async () => {
  it("all four writes committed together", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T11 Atomic ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    assert.ok(row.createdEntityId);
    createdAssetIds.push(row.createdEntityId!);

    // Asset exists
    const assetRes = await pool.query<{ id: string }>(
      `SELECT id FROM assets WHERE id=$1::uuid`, [row.createdEntityId]
    );
    assert.equal(assetRes.rows.length, 1, "Asset must exist in DB");

    // Audit log exists
    const auditRes = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM audit_logs WHERE "entityId"=$1::uuid AND action='REGISTER_ASSET'`,
      [row.createdEntityId]
    );
    assert.equal(Number(auditRes.rows[0]!.count), 1, "Audit log must exist");

    // Counter correct
    const batch = await getBatch(batchId);
    assert.equal(batch.successfulRows, 1);
  });
});

// ---------------------------------------------------------------------------
// T12: Sequence counter advances — second asset gets next sequence
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T12: sequence counter advances across rows", async () => {
  it("two assets in same category get consecutive sequence numbers", async () => {
    const { id: catId, prefix } = await dbCreateCategory();
    const year = new Date().getFullYear();

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 2);
    const row1Id = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T12 A ${ts()}`, "Condition *": "NEW",
    }, "PENDING", { categoryId: catId });
    const row2Id = await dbCreateRow(batchId, 3, {
      "Asset Name *": `T12 B ${ts()}`, "Condition *": "NEW",
    }, "PENDING", { categoryId: catId });

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const r1 = await getRow(row1Id);
    const r2 = await getRow(row2Id);
    assert.ok(r1.createdEntityId);
    assert.ok(r2.createdEntityId);
    createdAssetIds.push(r1.createdEntityId!, r2.createdEntityId!);

    const a1 = await getAsset(r1.createdEntityId!);
    const a2 = await getAsset(r2.createdEntityId!);

    // Extract sequence numbers
    const seq1 = parseInt(a1.assetTag.split("-")[2]!, 10);
    const seq2 = parseInt(a2.assetTag.split("-")[2]!, 10);
    assert.ok(seq1 > 0, "seq1 must be positive");
    assert.ok(seq2 > 0, "seq2 must be positive");
    assert.notEqual(seq1, seq2, "Sequences must differ");

    // Verify sequence counter was updated
    const seqRes = await pool.query<{ lastSequence: number }>(
      `SELECT ats."lastSequence" FROM asset_tag_sequences ats
       WHERE ats."assetCategoryId"=$1::uuid AND ats.year=$2`,
      [catId, year]
    );
    assert.ok(seqRes.rows.length > 0, "Sequence row must exist");
    assert.ok(seqRes.rows[0]!.lastSequence >= 2, "lastSequence must be at least 2");
  });
});

// ---------------------------------------------------------------------------
// T13: Mixed batch — some succeed, one fails on duplicate serial
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T13: mixed batch — success and domain failure", async () => {
  it("2 succeed, 1 fails on duplicate serial → COMPLETED_WITH_ERRORS", async () => {
    const { id: catId } = await dbCreateCategory();
    const dupSn = `SN-T13-DUP-${ts()}`;

    // Pre-create asset with duplicate serial
    const preRes = await pool.query<{ id: string }>(
      `INSERT INTO assets ("assetTag","serialNumber",name,"categoryId",condition,status,"updatedAt")
       VALUES ($1,$2,$3,$4::uuid,'NEW','AVAILABLE',NOW()) RETURNING id`,
      [`T13PRE-${ts()}`, dupSn, `T13 Pre ${ts()}`, catId]
    );
    createdAssetIds.push(preRes.rows[0]!.id);

    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 3);
    const row1Id = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T13 A ${ts()}`, "Condition *": "NEW",
    }, "PENDING", { categoryId: catId });
    const row2Id = await dbCreateRow(batchId, 3, {
      "Asset Name *":               `T13 B ${ts()}`,
      "Condition *":                "GOOD",
      "Manufacturer Serial Number": dupSn,
    }, "PENDING", { categoryId: catId });
    const row3Id = await dbCreateRow(batchId, 4, {
      "Asset Name *": `T13 C ${ts()}`, "Condition *": "FAIR",
    }, "PENDING", { categoryId: catId });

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

    if (r1.createdEntityId) createdAssetIds.push(r1.createdEntityId);
    if (r3.createdEntityId) createdAssetIds.push(r3.createdEntityId);
  });
});

// ---------------------------------------------------------------------------
// T14: isAssetTagUniqueViolation — adapter-pg metadata path
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T14: isAssetTagUniqueViolation uses adapter-pg metadata path", async () => {
  it("detects assets_assetTag_key via driverAdapterError.cause.constraint.index", async () => {
    const { isAssetTagUniqueViolation, isSerialNumberUniqueViolation } =
      await import("../services/assetService.js");

    // Simulate adapter-pg P2002 shape (verified against the live DB during Stage 5.7.5)
    const tagErr = {
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: { constraint: { index: "assets_assetTag_key" }, table: "assets" },
        },
      },
    };
    assert.ok(isAssetTagUniqueViolation(tagErr), "must detect assetTag violation");
    assert.ok(!isSerialNumberUniqueViolation(tagErr), "must not misclassify as serialNumber");

    const snErr = {
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: { constraint: { index: "assets_serialNumber_key" }, table: "assets" },
        },
      },
    };
    assert.ok(isSerialNumberUniqueViolation(snErr), "must detect serialNumber violation");
    assert.ok(!isAssetTagUniqueViolation(snErr), "must not misclassify as assetTag");

    // Unrelated constraint must not match either
    const otherErr = {
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: { constraint: { index: "departments_code_key" }, table: "departments" },
        },
      },
    };
    assert.ok(!isAssetTagUniqueViolation(otherErr));
    assert.ok(!isSerialNumberUniqueViolation(otherErr));
  });
});

// ---------------------------------------------------------------------------
// T15: serialNumber classified as DOMAIN_CONFLICT in prismaErrorUtils
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T15: assets_serialNumber_key classified as DOMAIN_CONFLICT", async () => {
  it("classifyImportError treats assets_serialNumber_key as DOMAIN_CONFLICT", async () => {
    const { classifyImportError } = await import("../utils/prismaErrorUtils.js");
    const fakeErr = {
      code: "P2002",
      meta: {
        driverAdapterError: {
          cause: {
            constraint: { index: "assets_serialNumber_key" },
            table: "assets",
          },
        },
      },
    };
    const result = classifyImportError(fakeErr);
    assert.equal(result.kind, "DOMAIN_CONFLICT");
    assert.equal(result.constraintName, "assets_serialNumber_key");
  });
});

// ---------------------------------------------------------------------------
// T16: Expired lease recovery — asset batch recoverable
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T16: expired lease recovery for asset batch", async () => {
  it("new executor recovers expired lease and completes asset batch", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T16 Recovery ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId });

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
    assert.equal(batch.executionAttempts, 1, "Recovery must not increment attempts");
    assert.equal(batch.leaseToken, null);

    const row = await getRow(rowId);
    if (row.status === "SUCCESS" && row.createdEntityId) {
      createdAssetIds.push(row.createdEntityId);
    }
  });
});

// ---------------------------------------------------------------------------
// T17: Concurrent execution — only one creates the asset
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T17: concurrent execution — asset not created twice", async () => {
  it("two concurrent executions: asset created at most once", async () => {
    const { id: catId, prefix } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": `T17 Concurrent ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId });

    const { ImportExecutionError } = await import("../services/importExecutionService.js");

    const results = await Promise.allSettled([
      runExecuteBatch(batchId),
      runExecuteBatch(batchId),
    ]);

    // Count assets created for this category
    const assetCount = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM assets WHERE "categoryId"=$1::uuid`,
      [catId]
    );
    assert.ok(
      Number(assetCount.rows[0]!.count) <= 1,
      "Asset must not be created twice"
    );

    // Collect created asset for cleanup
    const assetRes = await pool.query<{ id: string }>(
      `SELECT id FROM assets WHERE "categoryId"=$1::uuid`, [catId]
    );
    for (const r of assetRes.rows) createdAssetIds.push(r.id);

    const hasConflict =
      results.some((r) => r.status === "rejected" &&
        (r as PromiseRejectedResult).reason instanceof ImportExecutionError &&
        (r as PromiseRejectedResult).reason.code === "ALREADY_IN_PROGRESS") ||
      results.filter((r) => r.status === "fulfilled").length >= 1;
    assert.ok(hasConflict, "Concurrent execution must be serialized");
  });
});

// ---------------------------------------------------------------------------
// T18: PENDING_RETRY asset batch executes
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T18: PENDING_RETRY asset batch executes", async () => {
  it("PENDING_RETRY batch acquires lease and completes", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING_RETRY", 1);
    const rowId = await dbCreateRow(batchId, 2, {
      "Asset Name *": `T18 Retry ${ts()}`,
      "Condition *":  "GOOD",
    }, "PENDING", { categoryId: catId });
    await pool.query(
      `UPDATE import_batches SET "executionAttempts"=1 WHERE id=$1`, [batchId]
    );

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "COMPLETED");

    const batch = await getBatch(batchId);
    assert.equal(batch.executionAttempts, 2);

    const row = await getRow(rowId);
    assert.equal(row.status, "SUCCESS");
    if (row.createdEntityId) createdAssetIds.push(row.createdEntityId);
  });
});

// ---------------------------------------------------------------------------
// T19: MAX_ATTEMPTS blocks asset batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T19: MAX_ATTEMPTS blocks asset batch execution", async () => {
  it("PENDING asset batch with executionAttempts=3 cannot acquire lease", async () => {
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": `T19 MaxAttempts ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", { categoryId: catId });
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
// T20: Finalization rejects asset batch with PENDING rows
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T20: finalization rejects asset batch with PENDING rows", async () => {
  it("PENDING rows remain after abort — batch is FAILED not IN_PROGRESS", async () => {
    const { abortBatch } = await import("../services/importExecutionService.js");
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "IN_PROGRESS", 2);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": `T20 A ${ts()}`, "Condition *": "NEW",
    }, "SUCCESS", { categoryId: catId });
    await dbCreateRow(batchId, 3, {
      "Asset Name *": `T20 B ${ts()}`, "Condition *": "NEW",
    }, "PENDING", { categoryId: catId });

    const token = "f0f0f0f0-f0f0-f0f0-f0f0-f0f0f0f0f0f0";
    await pool.query(
      `UPDATE import_batches SET "leaseToken"=$1::uuid,
       "leaseExpiresAt"=NOW()+INTERVAL '5 minutes', "executionAttempts"=1
       WHERE id=$2`,
      [token, batchId]
    );

    const aborted = await abortBatch(batchId, token, "simulated abort");
    assert.equal(aborted, true);

    const batch = await getBatch(batchId);
    assert.equal(batch.status, "FAILED");
    assert.equal(batch.leaseToken, null);

    const pending = await pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM import_rows WHERE "batchId"=$1 AND status='PENDING'`,
      [batchId]
    );
    assert.equal(Number(pending.rows[0]!.count), 1, "PENDING row preserved after abort");
  });
});

// ---------------------------------------------------------------------------
// T21: Infrastructure failure — missing categoryId aborts batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T21: missing categoryId causes INFRASTRUCTURE abort", async () => {
  it("row with empty categoryId → batch FAILED", async () => {
    const batchId = await dbCreateBatch("serialized_assets", "PENDING", 1);
    // resolvedData is empty (no categoryId) — simulates unvalidated row
    await dbCreateRow(batchId, 2, {
      "Asset Name *": `T21 NoCat ${ts()}`,
      "Condition *":  "NEW",
    }, "PENDING", {});

    const outcome = await runExecuteBatch(batchId);
    assert.equal(outcome.status, "FAILED");

    const batch = await getBatch(batchId);
    assert.equal(batch.status, "FAILED");
  });
});

// ---------------------------------------------------------------------------
// T22: Stale executor cannot abort asset batch
// ---------------------------------------------------------------------------

describe("[DB-LIVE] T22: stale executor fencing for asset batch", async () => {
  it("abortBatch with wrong token returns false, batch stays IN_PROGRESS", async () => {
    const { abortBatch } = await import("../services/importExecutionService.js");
    const { id: catId } = await dbCreateCategory();
    const batchId = await dbCreateBatch("serialized_assets", "IN_PROGRESS", 1);
    await dbCreateRow(batchId, 2, {
      "Asset Name *": `T22 Stale ${ts()}`, "Condition *": "NEW",
    }, "PENDING", { categoryId: catId });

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

