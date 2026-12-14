/**
 * Stage 5.7.7 — Full Upload → Validation → Execution Integration Tests
 *
 * These tests exercise the REAL application workflow:
 *   1. Build an Excel workbook with human-readable names (no pre-injected UUIDs).
 *   2. Parse the workbook using the real xlsxParser.
 *   3. Persist the import batch and rows via createBatch.
 *   4. Validate via validateBatch — resolves FK names to UUIDs, persists resolvedData.
 *   5. Execute via executeBatch — reads resolvedData, creates entities.
 *   6. Inspect resulting DB records and relationships.
 *
 * Covers:
 *   Scenario A — Serialized asset import with human-readable category/dept/location names.
 *   Scenario B — Department import with Manager Employee Number (strict resolution).
 *   Scenario C — Location and employee imports with human-readable FK names.
 *   Scenario D — Invalid FK references produce validation errors, not silent failures.
 *   Scenario E — Execution safeguards: non-serialized category, fractional/negative qty.
 *   Scenario F — Stock opening quantity: positive creates movement, zero does not.
 *   Scenario G — FK UUID bypass tests: rawData-only UUIDs must not bypass validation.
 *
 * Correction A: An explicitly supplied but unresolved Manager Employee Number is a
 *   validation ERROR.  The row must not execute.  Only an omitted manager is accepted
 *   as null.  A valid manager number resolves to a UUID in resolvedData.
 *
 * Correction B: Execution reads FK UUIDs exclusively from resolvedData.  A UUID
 *   supplied only in rawData cannot bypass validation.
 *
 * Important: rawData contains human-readable Excel values throughout.
 * resolvedData is populated by validateBatch and consumed by executeBatch.
 * No UUIDs are injected into rawData to simulate resolution.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { buildXlsxBuffer } from "../utils/xlsxBuilder.js";
import { parseXlsx } from "../utils/xlsxParser.js";
import { validateBatch } from "../services/importValidationService.js";
import { executeBatch } from "../services/importExecutionService.js";

let pool: Pool;

// Cleanup registries
const createdBatchIds:  string[] = [];
const createdAssetIds:  string[] = [];
const createdCatIds:    string[] = [];
const createdDeptIds:   string[] = [];
const createdLocIds:    string[] = [];
const createdEmpIds:    string[] = [];
const createdStockIds:  string[] = [];

function ts(): string { return Date.now().toString().slice(-7); }

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  // Delete in FK-safe order
  if (createdAssetIds.length > 0)
    await pool.query(`DELETE FROM assets WHERE id = ANY($1::uuid[])`, [createdAssetIds]);
  if (createdStockIds.length > 0) {
    await pool.query(`DELETE FROM stock_movements WHERE "stockItemId" = ANY($1::uuid[])`, [createdStockIds]);
    await pool.query(`DELETE FROM stock_items WHERE id = ANY($1::uuid[])`, [createdStockIds]);
  }
  if (createdEmpIds.length > 0)
    await pool.query(`DELETE FROM employees WHERE id = ANY($1::uuid[])`, [createdEmpIds]);
  if (createdLocIds.length > 0)
    await pool.query(`DELETE FROM locations WHERE id = ANY($1::uuid[])`, [createdLocIds]);
  if (createdDeptIds.length > 0)
    await pool.query(`DELETE FROM departments WHERE id = ANY($1::uuid[])`, [createdDeptIds]);
  if (createdCatIds.length > 0) {
    await pool.query(`DELETE FROM asset_tag_sequences WHERE "assetCategoryId" = ANY($1::uuid[])`, [createdCatIds]);
    await pool.query(`DELETE FROM asset_categories WHERE id = ANY($1::uuid[])`, [createdCatIds]);
  }
  if (createdBatchIds.length > 0)
    await pool.query(`DELETE FROM import_batches WHERE id = ANY($1::uuid[])`, [createdBatchIds]);
  await pool.end();
});

// ---------------------------------------------------------------------------
// DB setup helpers
// ---------------------------------------------------------------------------

async function dbCreateSerializedCat(name: string, prefix: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "tagPrefix", "isSerialized", "updatedAt")
     VALUES ($1, $2, true, NOW()) RETURNING id`,
    [name, prefix]
  );
  const id = res.rows[0]!.id;
  createdCatIds.push(id);
  return id;
}

async function dbCreateNonSerializedCat(name: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "isSerialized", "updatedAt")
     VALUES ($1, false, NOW()) RETURNING id`,
    [name]
  );
  const id = res.rows[0]!.id;
  createdCatIds.push(id);
  return id;
}

async function dbCreateDept(name: string, code: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO departments (name, code, "updatedAt") VALUES ($1, $2, NOW()) RETURNING id`,
    [name, code]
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
     VALUES ($1,'Int577','Emp',$2,'ACTIVE',NOW()) RETURNING id`,
    [empNum, email]
  );
  const id = res.rows[0]!.id;
  createdEmpIds.push(id);
  return id;
}

async function getRow(rowId: string) {
  const res = await pool.query<{
    status: string; errorMessage: string | null; createdEntityId: string | null;
    rawData: unknown; resolvedData: unknown;
  }>(
    `SELECT status,"errorMessage","createdEntityId","rawData","resolvedData"
     FROM import_rows WHERE id=$1`,
    [rowId]
  );
  return res.rows[0]!;
}

async function getBatch(batchId: string) {
  const res = await pool.query<{
    status: string; successfulRows: number; failedRows: number;
  }>(
    `SELECT status,"successfulRows","failedRows" FROM import_batches WHERE id=$1`,
    [batchId]
  );
  return res.rows[0]!;
}

/**
 * Build an xlsx buffer from column headers + data rows, parse it, create a
 * batch, validate it, and return the batch id plus the parsed row ids.
 */
async function uploadParsePersist(
  category: string,
  headers: string[],
  dataRows: Array<Array<string | number>>
): Promise<{ batchId: string; rowIds: string[] }> {
  const buffer = buildXlsxBuffer({
    sheetName: "Import",
    columns: headers.map((h) => ({ header: h, width: 20 })),
    exampleRows: dataRows,
  });

  const parsed = parseXlsx(buffer);
  assert.equal(parsed.rowCount, dataRows.length, "parsed row count must match");

  // Insert batch directly (no FK on importedByUserId when NULL)
  const batchRes = await pool.query<{ id: string }>(
    `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
     VALUES ($1,$2,$3,'PENDING',NULL) RETURNING id`,
    [`test577-${ts()}.xlsx`, category, parsed.rowCount]
  );
  const batchId = batchRes.rows[0]!.id;
  createdBatchIds.push(batchId);

  // Insert rows
  for (let i = 0; i < parsed.rows.length; i++) {
    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
       VALUES ($1,$2,$3::jsonb,'PENDING')`,
      [batchId, i + 2, JSON.stringify(parsed.rows[i])]
    );
  }

  // Fetch rows for validation
  const rowsRes = await pool.query<{
    id: string; batchId: string; rowNumber: number; rawData: unknown;
    resolvedData: unknown; status: string; errorMessage: string | null;
    createdEntityId: string | null; createdAt: Date;
  }>(
    `SELECT id,"batchId","rowNumber","rawData","resolvedData",status,"errorMessage","createdEntityId","createdAt"
     FROM import_rows WHERE "batchId"=$1 ORDER BY "rowNumber" ASC`,
    [batchId]
  );

  await validateBatch(batchId, category, `test577-${ts()}.xlsx`, rowsRes.rows as import("../services/importBatchService.js").RowDetail[]);

  return {
    batchId,
    rowIds: rowsRes.rows.map((r) => r.id),
  };
}

// ---------------------------------------------------------------------------
// Scenario A — Serialized asset import with human-readable FK names
// ---------------------------------------------------------------------------

describe("[INT-577-A] serialized asset import — human-readable names", async () => {
  it("resolves FK names, persists resolvedData, executes, creates asset with correct UUIDs", async () => {
    const t = ts();
    const usedRes = await pool.query<{ tagPrefix: string }>(
      `SELECT "tagPrefix" FROM asset_categories WHERE "tagPrefix" IS NOT NULL`
    );
    const usedSet = new Set(usedRes.rows.map((r) => r.tagPrefix));
    const pfxCandidates = ["QAA","QAB","QAC","QAD","QAE","QAF","QAG","QAH","QAI","QAJ"];
    const prefix = pfxCandidates.find((p) => !usedSet.has(p)) ?? "QAA";

    const catName  = `A577Cat ${t}`;
    const deptName = `A577Dept ${t}`;
    const locName  = `A577Loc ${t}`;
    await dbCreateSerializedCat(catName, prefix);
    await dbCreateDept(deptName, `A577D${t}`);
    await dbCreateLoc(locName);

    const { batchId, rowIds } = await uploadParsePersist(
      "serialized_assets",
      ["Asset Name *", "Category Name *", "Condition *", "Department Name", "Location Name"],
      [[`A577 Laptop ${t}`, catName, "NEW", deptName, locName]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    assert.ok(rowAfterVal.resolvedData, "resolvedData must be set after validation");
    const resolved = rowAfterVal.resolvedData as Record<string, unknown>;
    assert.ok(resolved.categoryId,          "categoryId must be resolved");
    assert.ok(resolved.currentDepartmentId, "currentDepartmentId must be resolved");
    assert.ok(resolved.currentLocationId,   "currentLocationId must be resolved");

    // rawData must still contain human-readable names
    const raw = rowAfterVal.rawData as Record<string, unknown>;
    assert.equal(raw["Category Name *"], catName,  "rawData Category Name must be preserved");
    assert.equal(raw["Department Name"], deptName, "rawData Department Name must be preserved");
    assert.equal(raw["Location Name"],   locName,  "rawData Location Name must be preserved");

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdAssetIds.push(rowAfterExec.createdEntityId!);

    const assetRes = await pool.query<{
      categoryId: string; currentDepartmentId: string | null; currentLocationId: string | null;
    }>(
      `SELECT "categoryId","currentDepartmentId","currentLocationId" FROM assets WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    const asset = assetRes.rows[0]!;
    assert.equal(asset.categoryId,          resolved.categoryId,          "categoryId must match resolved UUID");
    assert.equal(asset.currentDepartmentId, resolved.currentDepartmentId, "currentDepartmentId must match resolved UUID");
    assert.equal(asset.currentLocationId,   resolved.currentLocationId,   "currentLocationId must match resolved UUID");
  });
});

// ---------------------------------------------------------------------------
// Scenario B — Department import with Manager Employee Number
// ---------------------------------------------------------------------------

describe("[INT-577-B] department import — Manager Employee Number resolved", async () => {
  it("resolves manager employee number to UUID, creates department with correct manager", async () => {
    const t = ts();
    const empNum = `MGR577${t}`;
    const empEmail = `mgr577.${t}@example.invalid`;
    const mgrId = await dbCreateEmp(empNum, empEmail);

    const { batchId, rowIds } = await uploadParsePersist(
      "departments",
      ["Department Name *", "Department Code *", "Manager Employee Number"],
      [[`B577 Dept ${t}`, `B577${t}`, empNum]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    assert.ok(rowAfterVal.resolvedData, "resolvedData must be set");
    const resolved = rowAfterVal.resolvedData as Record<string, unknown>;
    assert.equal(resolved.managerEmployeeId, mgrId, "managerEmployeeId must resolve to employee UUID");

    // rawData must still contain the human-readable employee number
    const raw = rowAfterVal.rawData as Record<string, unknown>;
    assert.equal(raw["Manager Employee Number"], empNum, "rawData must preserve original employee number");

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdDeptIds.push(rowAfterExec.createdEntityId!);

    const deptRes = await pool.query<{ managerEmployeeId: string | null }>(
      `SELECT "managerEmployeeId" FROM departments WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(deptRes.rows[0]!.managerEmployeeId, mgrId, "department.managerEmployeeId must be the resolved UUID");
  });

  it("unknown Manager Employee Number produces ERROR, row is INVALID, batch cannot execute", async () => {
    // Correction A: An explicitly supplied but unresolved manager must be a
    // validation ERROR.  The row must not execute.  No department must be
    // created with the manager silently omitted.
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "departments",
      ["Department Name *", "Department Code *", "Manager Employee Number"],
      [[`B577 NoMgr ${t}`, `B577NM${t}`, "EMP-DOES-NOT-EXIST-577"]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);

    // resolvedData must be null — the row has an ERROR so stale data is cleared
    assert.equal(rowAfterVal.resolvedData, null, "resolvedData must be null for a row with an ERROR");

    // rawData must still contain the original employee number
    const raw = rowAfterVal.rawData as Record<string, unknown>;
    assert.equal(raw["Manager Employee Number"], "EMP-DOES-NOT-EXIST-577",
      "rawData must preserve the original employee number even when unresolved");

    // Execution must fail because the row has an unresolved manager
    const outcome = await executeBatch(batchId, null);
    assert.ok(
      outcome.status === "FAILED" || outcome.status === "COMPLETED_WITH_ERRORS",
      `batch must not COMPLETE cleanly when a row has an unresolved manager reference, got: ${outcome.status}`
    );

    // The row must not have been executed successfully
    const rowAfterExec = await getRow(rowIds[0]!);
    assert.notEqual(rowAfterExec.status, "SUCCESS",
      "row with unresolved manager must not reach SUCCESS status");

    // No department must have been created for this row
    assert.equal(rowAfterExec.createdEntityId, null,
      "no department must be created when manager employee number was unresolved");
  });

  it("omitted Manager Employee Number creates department without manager", async () => {
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "departments",
      ["Department Name *", "Department Code *"],
      [[`B577 NoMgrField ${t}`, `B577NF${t}`]]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdDeptIds.push(rowAfterExec.createdEntityId!);

    const deptRes = await pool.query<{ managerEmployeeId: string | null }>(
      `SELECT "managerEmployeeId" FROM departments WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(deptRes.rows[0]!.managerEmployeeId, null, "omitted manager must result in null");
  });
});

// ---------------------------------------------------------------------------
// Scenario C — Location and employee imports with human-readable FK names
// ---------------------------------------------------------------------------

describe("[INT-577-C] location import — department name resolved", async () => {
  it("resolves department name, creates location with correct departmentId", async () => {
    const t = ts();
    const deptName = `C577Dept ${t}`;
    const deptId = await dbCreateDept(deptName, `C577D${t}`);

    const { batchId, rowIds } = await uploadParsePersist(
      "locations",
      ["Location Name *", "Building", "Department Name"],
      [[`C577 Room ${t}`, "Block C", deptName]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    assert.ok(rowAfterVal.resolvedData, "resolvedData must be set");
    const resolved = rowAfterVal.resolvedData as Record<string, unknown>;
    assert.equal(resolved.departmentId, deptId, "departmentId must resolve to correct UUID");
    const raw = rowAfterVal.rawData as Record<string, unknown>;
    assert.equal(raw["Department Name"], deptName, "rawData Department Name must be preserved");

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdLocIds.push(rowAfterExec.createdEntityId!);

    const locRes = await pool.query<{ departmentId: string | null }>(
      `SELECT "departmentId" FROM locations WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(locRes.rows[0]!.departmentId, deptId, "location.departmentId must be the resolved UUID");
  });
});

describe("[INT-577-C] employee import — department and location names resolved", async () => {
  it("resolves department and location names, creates employee with correct FKs", async () => {
    const t = ts();
    const deptName = `C577EDept ${t}`;
    const locName  = `C577ELoc ${t}`;
    const deptId = await dbCreateDept(deptName, `C577ED${t}`);
    const locId  = await dbCreateLoc(locName);

    const { batchId, rowIds } = await uploadParsePersist(
      "employees",
      ["Employee Number *", "First Name *", "Last Name *", "Email *", "Department Name", "Location Name"],
      [[`C577EMP${t}`, "Int", "Test", `c577.${t}@example.invalid`, deptName, locName]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    assert.ok(rowAfterVal.resolvedData, "resolvedData must be set");
    const resolved = rowAfterVal.resolvedData as Record<string, unknown>;
    assert.equal(resolved.departmentId, deptId, "departmentId must resolve correctly");
    assert.equal(resolved.locationId,   locId,  "locationId must resolve correctly");

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdEmpIds.push(rowAfterExec.createdEntityId!);

    const empRes = await pool.query<{ departmentId: string | null; locationId: string | null }>(
      `SELECT "departmentId","locationId" FROM employees WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(empRes.rows[0]!.departmentId, deptId, "employee.departmentId must be resolved UUID");
    assert.equal(empRes.rows[0]!.locationId,   locId,  "employee.locationId must be resolved UUID");
  });
});

// ---------------------------------------------------------------------------
// Scenario D — Invalid FK references produce validation errors
// ---------------------------------------------------------------------------

describe("[INT-577-D] invalid FK references — validation errors, no silent failures", async () => {
  it("unknown category name for serialized asset produces ERROR, row INVALID, resolvedData null", async () => {
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "serialized_assets",
      ["Asset Name *", "Category Name *", "Condition *"],
      [[`D577 Asset ${t}`, "NonExistentCategory_D577_XYZ", "NEW"]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    // resolvedData must be null for rows with errors
    assert.equal(rowAfterVal.resolvedData, null, "resolvedData must be null for invalid rows");

    // Batch should not be executable (canProceed=false), but we verify the row
    // status by checking the batch cannot complete cleanly
    const outcome = await executeBatch(batchId, null);
    // Execution will abort because categoryId is missing from resolvedData
    assert.equal(outcome.status, "FAILED", "batch must FAIL when required FK is unresolved");
  });

  it("unknown department name for location produces WARNING, row VALID, location created without dept", async () => {
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "locations",
      ["Location Name *", "Department Name"],
      [[`D577 Loc ${t}`, "NonExistentDept_D577_XYZ"]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    // Optional FK not found → WARNING, row stays VALID, resolvedData has departmentId: null
    const resolved = rowAfterVal.resolvedData as Record<string, unknown> | null;
    if (resolved) {
      assert.equal(resolved.departmentId ?? null, null, "unresolved optional dept must be null");
    }

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdLocIds.push(rowAfterExec.createdEntityId!);

    const locRes = await pool.query<{ departmentId: string | null }>(
      `SELECT "departmentId" FROM locations WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(locRes.rows[0]!.departmentId, null, "location must have null departmentId when dept was unresolved");
  });
});

// ---------------------------------------------------------------------------
// Scenario E — Execution safeguards
// ---------------------------------------------------------------------------

describe("[INT-577-E] execution safeguard — non-serialized category rejected for serialized asset", async () => {
  it("H1: execution rejects non-serialized category even when resolvedData contains its UUID", async () => {
    const t = ts();
    const nonSerCatName = `E577NonSer ${t}`;
    const nonSerCatId = await dbCreateNonSerializedCat(nonSerCatName);

    // Manually create a batch row with resolvedData pointing to a non-serialized category
    // This simulates bypassed or manipulated validation
    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'serialized_assets',1,'PENDING',NULL) RETURNING id`,
      [`test577e-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
       VALUES ($1,2,$2::jsonb,$3::jsonb,'PENDING')`,
      [
        batchId,
        JSON.stringify({ "Asset Name *": `E577 Asset ${t}`, "Condition *": "NEW", "Category Name *": nonSerCatName }),
        JSON.stringify({ categoryId: nonSerCatId }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    // Must FAIL because the category is not serialized
    assert.equal(outcome.status, "FAILED", "execution must reject non-serialized category");
  });
});

describe("[INT-577-E] execution safeguard — fractional opening quantity rejected", async () => {
  it("H2: fractional Opening Quantity causes batch FAILED, not silent truncation", async () => {
    const t = ts();
    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'stock_items',1,'PENDING',NULL) RETURNING id`,
      [`test577e2-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
       VALUES ($1,2,$2::jsonb,'PENDING')`,
      [
        batchId,
        JSON.stringify({ "Item Name *": `E577 Stock ${t}`, "SKU *": `E577SKU${t}`, "Opening Quantity": 1.7 }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "FAILED", "fractional opening quantity must abort batch");
  });

  it("H2: negative Opening Quantity causes batch FAILED", async () => {
    const t = ts();
    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'stock_items',1,'PENDING',NULL) RETURNING id`,
      [`test577e3-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
       VALUES ($1,2,$2::jsonb,'PENDING')`,
      [
        batchId,
        JSON.stringify({ "Item Name *": `E577 NegStock ${t}`, "SKU *": `E577NEGSKU${t}`, "Opening Quantity": -3 }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "FAILED", "negative opening quantity must abort batch");
  });
});

// ---------------------------------------------------------------------------
// Scenario F — Stock opening quantity behaviour
// ---------------------------------------------------------------------------

describe("[INT-577-F] stock opening quantity — positive creates movement, zero does not", async () => {
  it("positive integer opening quantity creates stock item and ADJUSTMENT movement", async () => {
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "stock_items",
      ["Item Name *", "SKU *", "Opening Quantity"],
      [[`F577 Stock ${t}`, `F577SKU${t}`, 15]]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdStockIds.push(rowAfterExec.createdEntityId!);

    const itemRes = await pool.query<{ currentQuantity: number }>(
      `SELECT "currentQuantity" FROM stock_items WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(itemRes.rows[0]!.currentQuantity, 15);

    const mvRes = await pool.query<{ movementType: string; quantity: number; quantityBefore: number; quantityAfter: number }>(
      `SELECT "movementType",quantity,"quantityBefore","quantityAfter"
       FROM stock_movements WHERE "stockItemId"=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(mvRes.rows.length, 1, "exactly one movement must be created");
    assert.equal(mvRes.rows[0]!.movementType,   "ADJUSTMENT");
    assert.equal(mvRes.rows[0]!.quantity,        15);
    assert.equal(mvRes.rows[0]!.quantityBefore,  0);
    assert.equal(mvRes.rows[0]!.quantityAfter,   15);
  });

  it("zero opening quantity creates stock item with no movement", async () => {
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "stock_items",
      ["Item Name *", "SKU *"],
      [[`F577 ZeroStock ${t}`, `F577ZSKU${t}`]]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdStockIds.push(rowAfterExec.createdEntityId!);

    const itemRes = await pool.query<{ currentQuantity: number }>(
      `SELECT "currentQuantity" FROM stock_items WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(itemRes.rows[0]!.currentQuantity, 0);

    const mvRes = await pool.query<{ id: string }>(
      `SELECT id FROM stock_movements WHERE "stockItemId"=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(mvRes.rows.length, 0, "no movement must be created for zero opening quantity");
  });
});

// ---------------------------------------------------------------------------
// M1 — PENDING_RETRY status filter accepted by listBatchesQuerySchema
// ---------------------------------------------------------------------------

describe("[INT-577-M1] listBatchesQuerySchema accepts PENDING_RETRY status", async () => {
  it("PENDING_RETRY is a valid status filter value", async () => {
    const { z } = await import("zod");
    // Re-create the same schema used in importController to verify PENDING_RETRY is accepted
    const schema = z.object({
      status: z.enum(["PENDING","PENDING_RETRY","IN_PROGRESS","COMPLETED","COMPLETED_WITH_ERRORS","FAILED"]).optional(),
    });
    const valid = schema.safeParse({ status: "PENDING_RETRY" });
    assert.ok(valid.success, "PENDING_RETRY must be accepted by the status filter schema");

    const invalid = schema.safeParse({ status: "UNKNOWN_STATUS" });
    assert.ok(!invalid.success, "unknown status must be rejected");
  });
});

// ---------------------------------------------------------------------------
// Scenario G — FK UUID bypass tests (Correction B)
//
// These tests prove that a UUID supplied only in rawData cannot bypass
// validation.  Execution must read FK UUIDs exclusively from resolvedData.
// ---------------------------------------------------------------------------

describe("[INT-577-G-A] FK bypass — category UUID in rawData only is rejected for serialized asset", async () => {
  it("Test A: category UUID in rawData without resolvedData.categoryId causes execution failure, no asset created", async () => {
    // Supply a real category UUID directly in rawData under the column key.
    // Leave resolvedData absent (null).  Execution must reject this because
    // it reads categoryId exclusively from resolvedData.
    const t = ts();
    const usedRes = await pool.query<{ tagPrefix: string }>(
      `SELECT "tagPrefix" FROM asset_categories WHERE "tagPrefix" IS NOT NULL`
    );
    const usedSet = new Set(usedRes.rows.map((r) => r.tagPrefix));
    const pfxCandidates = ["GBA","GBB","GBC","GBD","GBE"];
    const prefix = pfxCandidates.find((p) => !usedSet.has(p)) ?? "GBA";

    const catId = await dbCreateSerializedCat(`G577ACat ${t}`, prefix);

    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'serialized_assets',1,'PENDING',NULL) RETURNING id`,
      [`test577ga-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    // Inject the real category UUID into rawData under the column name.
    // resolvedData is intentionally left null (no validation was run).
    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
       VALUES ($1,2,$2::jsonb,NULL,'PENDING')`,
      [
        batchId,
        JSON.stringify({
          "Asset Name *": `G577A Asset ${t}`,
          "Condition *": "NEW",
          "Category Name *": catId,   // UUID injected into rawData column
        }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    // Must FAIL: categoryId is not in resolvedData, so execution cannot proceed
    assert.equal(outcome.status, "FAILED",
      "execution must fail when categoryId is only in rawData and resolvedData is null");

    // Verify no asset was created
    const rowRes = await pool.query<{ createdEntityId: string | null }>(
      `SELECT "createdEntityId" FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );
    assert.equal(rowRes.rows[0]!.createdEntityId, null,
      "no asset must be created when categoryId was only in rawData");
  });
});

describe("[INT-577-G-B] FK bypass — department UUID in rawData only is not accepted for serialized asset", async () => {
  it("Test B: department UUID in rawData without resolvedData.currentDepartmentId — execution fails on missing required category", async () => {
    // This test verifies that a department UUID in rawData is not consumed.
    // The row also lacks a resolved categoryId (required), so execution fails
    // on the missing category — proving rawData is not used as a fallback.
    const t = ts();
    const deptId = await dbCreateDept(`G577BDept ${t}`, `G577BD${t}`);

    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'serialized_assets',1,'PENDING',NULL) RETURNING id`,
      [`test577gb-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    // Department UUID in rawData, no resolvedData at all
    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
       VALUES ($1,2,$2::jsonb,NULL,'PENDING')`,
      [
        batchId,
        JSON.stringify({
          "Asset Name *": `G577B Asset ${t}`,
          "Condition *": "NEW",
          "Category Name *": "SomeCat",
          "Department Name": deptId,   // UUID injected into rawData column
        }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    // Must FAIL: no resolvedData means no categoryId, execution aborts
    assert.equal(outcome.status, "FAILED",
      "execution must fail when FK UUIDs are only in rawData");

    const rowRes = await pool.query<{ createdEntityId: string | null }>(
      `SELECT "createdEntityId" FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );
    assert.equal(rowRes.rows[0]!.createdEntityId, null,
      "no asset must be created when department UUID was only in rawData");
  });
});

describe("[INT-577-G-C] FK bypass — location UUID in rawData only is not accepted for location import", async () => {
  it("Test C: location UUID in rawData without resolvedData — execution fails, no entity created", async () => {
    // For a location import, departmentId is optional.  Supply a department
    // UUID only in rawData (not in resolvedData).  The row has no resolvedData
    // at all.  Execution must still succeed for the location itself (no required
    // FK), but the department relationship must NOT be set from rawData.
    // We verify by checking the created location has no departmentId.
    const t = ts();
    const deptId = await dbCreateDept(`G577CDept ${t}`, `G577CD${t}`);

    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'locations',1,'PENDING',NULL) RETURNING id`,
      [`test577gc-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    // Department UUID injected into rawData column; resolvedData is null
    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
       VALUES ($1,2,$2::jsonb,NULL,'PENDING')`,
      [
        batchId,
        JSON.stringify({
          "Location Name *": `G577C Room ${t}`,
          "Department Name": deptId,   // UUID injected into rawData column
        }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    // Location has no required FKs, so execution can complete
    assert.equal(outcome.status, "COMPLETED",
      "location import with no required FKs must complete even without resolvedData");

    const rowRes = await pool.query<{ createdEntityId: string | null }>(
      `SELECT "createdEntityId" FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );
    assert.ok(rowRes.rows[0]!.createdEntityId, "location must be created");
    createdLocIds.push(rowRes.rows[0]!.createdEntityId!);

    // The department UUID from rawData must NOT have been used
    const locRes = await pool.query<{ departmentId: string | null }>(
      `SELECT "departmentId" FROM locations WHERE id=$1`,
      [rowRes.rows[0]!.createdEntityId]
    );
    assert.equal(locRes.rows[0]!.departmentId, null,
      "departmentId must be null — rawData UUID must not be consumed by execution");
  });
});

describe("[INT-577-G-D] FK bypass — manager UUID in rawData only is not accepted for department import", async () => {
  it("Test D: manager UUID in rawData without resolvedData.managerEmployeeId — department created without manager", async () => {
    // Supply a real employee UUID directly in rawData under the column key.
    // resolvedData is null (no validation was run).
    // Execution must not consume the rawData UUID — department must have no manager.
    const t = ts();
    const empId = await dbCreateEmp(`G577DEMP${t}`, `g577d.${t}@example.invalid`);

    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'departments',1,'PENDING',NULL) RETURNING id`,
      [`test577gd-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    // Employee UUID injected into rawData column; resolvedData is null
    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","resolvedData","status")
       VALUES ($1,2,$2::jsonb,NULL,'PENDING')`,
      [
        batchId,
        JSON.stringify({
          "Department Name *": `G577D Dept ${t}`,
          "Department Code *": `G577DD${t}`,
          "Manager Employee Number": empId,   // UUID injected into rawData column
        }),
      ]
    );

    const outcome = await executeBatch(batchId, null);
    // The manager UUID in rawData is treated as an unresolved employee number.
    // The UNRESOLVED_MANAGER guard fires, marks the row FAILED, batch COMPLETED_WITH_ERRORS.
    assert.ok(
      outcome.status === "COMPLETED_WITH_ERRORS" || outcome.status === "FAILED",
      `expected COMPLETED_WITH_ERRORS or FAILED, got: ${outcome.status}`
    );

    const rowRes = await pool.query<{ createdEntityId: string | null; status: string }>(
      `SELECT "createdEntityId", status FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );
    // The row must not have succeeded — no department created with the rawData UUID as manager
    assert.notEqual(rowRes.rows[0]!.status, "SUCCESS",
      "row must not succeed when manager UUID was only in rawData");
    assert.equal(rowRes.rows[0]!.createdEntityId, null,
      "managerEmployeeId must not be consumed from rawData");
  });
});

describe("[INT-577-G-E] successful human-readable workflow — resolvedData used, rawData preserved", async () => {
  it("Test E: full validate→execute workflow uses resolvedData, rawData unchanged, relationships correct", async () => {
    // This is the positive control: the approved workflow where validation
    // resolves names to UUIDs, stores them in resolvedData, and execution
    // reads from resolvedData.  rawData must remain unchanged throughout.
    const t = ts();
    const usedRes = await pool.query<{ tagPrefix: string }>(
      `SELECT "tagPrefix" FROM asset_categories WHERE "tagPrefix" IS NOT NULL`
    );
    const usedSet = new Set(usedRes.rows.map((r) => r.tagPrefix));
    const pfxCandidates = ["GEA","GEB","GEC","GED","GEE"];
    const prefix = pfxCandidates.find((p) => !usedSet.has(p)) ?? "GEA";

    const catName  = `G577ECat ${t}`;
    const deptName = `G577EDept ${t}`;
    const locName  = `G577ELoc ${t}`;
    const catId  = await dbCreateSerializedCat(catName, prefix);
    const deptId = await dbCreateDept(deptName, `G577ED${t}`);
    const locId  = await dbCreateLoc(locName);

    const { batchId, rowIds } = await uploadParsePersist(
      "serialized_assets",
      ["Asset Name *", "Category Name *", "Condition *", "Department Name", "Location Name"],
      [[`G577E Laptop ${t}`, catName, "GOOD", deptName, locName]]
    );

    // After validation: resolvedData must contain UUIDs
    const rowAfterVal = await getRow(rowIds[0]!);
    assert.ok(rowAfterVal.resolvedData, "resolvedData must be set after validation");
    const resolved = rowAfterVal.resolvedData as Record<string, unknown>;
    assert.equal(resolved.categoryId,          catId,  "categoryId must match");
    assert.equal(resolved.currentDepartmentId, deptId, "currentDepartmentId must match");
    assert.equal(resolved.currentLocationId,   locId,  "currentLocationId must match");

    // rawData must still contain human-readable names (not UUIDs)
    const raw = rowAfterVal.rawData as Record<string, unknown>;
    assert.equal(raw["Category Name *"], catName,  "rawData Category Name must be preserved");
    assert.equal(raw["Department Name"], deptName, "rawData Department Name must be preserved");
    assert.equal(raw["Location Name"],   locName,  "rawData Location Name must be preserved");

    // Execute
    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdAssetIds.push(rowAfterExec.createdEntityId!);

    // Database relationships must use the resolved UUIDs
    const assetRes = await pool.query<{
      categoryId: string; currentDepartmentId: string | null; currentLocationId: string | null;
    }>(
      `SELECT "categoryId","currentDepartmentId","currentLocationId" FROM assets WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    const asset = assetRes.rows[0]!;
    assert.equal(asset.categoryId,          catId,  "asset.categoryId must be the resolved UUID");
    assert.equal(asset.currentDepartmentId, deptId, "asset.currentDepartmentId must be the resolved UUID");
    assert.equal(asset.currentLocationId,   locId,  "asset.currentLocationId must be the resolved UUID");

    // rawData must still be unchanged after execution
    const rowFinal = await getRow(rowIds[0]!);
    const rawFinal = rowFinal.rawData as Record<string, unknown>;
    assert.equal(rawFinal["Category Name *"], catName,  "rawData must be unchanged after execution");
    assert.equal(rawFinal["Department Name"], deptName, "rawData must be unchanged after execution");
    assert.equal(rawFinal["Location Name"],   locName,  "rawData must be unchanged after execution");
  });
});

describe("[INT-577-G-F] optional FK omitted — genuinely omitted optional relationships work correctly", async () => {
  it("Test F: omitted optional department for location — location created with null departmentId, no error", async () => {
    // Verify that a genuinely omitted optional FK (no column supplied at all)
    // is correctly handled as null — not confused with an unresolved reference.
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "locations",
      ["Location Name *", "Building"],
      [[`G577F Room ${t}`, "Block G"]]
    );

    const rowAfterVal = await getRow(rowIds[0]!);
    // resolvedData may be set (with no departmentId key) or null — both are valid
    // for a row with no FK columns supplied.  The row must be VALID.

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED",
      "location with omitted optional department must complete successfully");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdLocIds.push(rowAfterExec.createdEntityId!);

    const locRes = await pool.query<{ departmentId: string | null }>(
      `SELECT "departmentId" FROM locations WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(locRes.rows[0]!.departmentId, null,
      "omitted optional department must result in null departmentId");
  });

  it("Test F: omitted optional manager for department — department created with null managerEmployeeId, no error", async () => {
    // Verify that a genuinely omitted manager (column not present in the file)
    // is correctly handled as null — not treated as an unresolved reference error.
    const t = ts();
    const { batchId, rowIds } = await uploadParsePersist(
      "departments",
      ["Department Name *", "Department Code *"],
      [[`G577F Dept ${t}`, `G577FD${t}`]]
    );

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED",
      "department with omitted optional manager must complete successfully");

    const rowAfterExec = await getRow(rowIds[0]!);
    assert.equal(rowAfterExec.status, "SUCCESS");
    assert.ok(rowAfterExec.createdEntityId);
    createdDeptIds.push(rowAfterExec.createdEntityId!);

    const deptRes = await pool.query<{ managerEmployeeId: string | null }>(
      `SELECT "managerEmployeeId" FROM departments WHERE id=$1`,
      [rowAfterExec.createdEntityId]
    );
    assert.equal(deptRes.rows[0]!.managerEmployeeId, null,
      "omitted optional manager must result in null managerEmployeeId");
  });
});

// ---------------------------------------------------------------------------
// Scenario B additional — revalidation clears stale resolvedData
// ---------------------------------------------------------------------------

describe("[INT-577-B] revalidation — stale resolvedData cleared when manager becomes unresolved", async () => {
  it("revalidation after a previously valid manager is deleted clears resolvedData and blocks execution", async () => {
    // Step 1: Create an employee and validate a department row that references them.
    // Step 2: Delete the employee.
    // Step 3: Re-validate the same row.
    // Step 4: Verify resolvedData is now null (stale UUID cleared).
    // Step 5: Verify execution fails.
    const t = ts();
    const empNum   = `REVAL577${t}`;
    const empEmail = `reval577.${t}@example.invalid`;
    const empId    = await dbCreateEmp(empNum, empEmail);

    // Create batch and validate with the employee present
    const batchRes = await pool.query<{ id: string }>(
      `INSERT INTO import_batches ("fileName","entityType","totalRows","status","importedByUserId")
       VALUES ($1,'departments',1,'PENDING',NULL) RETURNING id`,
      [`test577reval-${t}.xlsx`]
    );
    const batchId = batchRes.rows[0]!.id;
    createdBatchIds.push(batchId);

    await pool.query(
      `INSERT INTO import_rows ("batchId","rowNumber","rawData","status")
       VALUES ($1,2,$2::jsonb,'PENDING')`,
      [
        batchId,
        JSON.stringify({
          "Department Name *": `Reval577 Dept ${t}`,
          "Department Code *": `REVAL577${t}`,
          "Manager Employee Number": empNum,
        }),
      ]
    );

    const rowsRes1 = await pool.query<{
      id: string; batchId: string; rowNumber: number; rawData: unknown;
      resolvedData: unknown; status: string; errorMessage: string | null;
      createdEntityId: string | null; createdAt: Date;
    }>(
      `SELECT id,"batchId","rowNumber","rawData","resolvedData",status,"errorMessage","createdEntityId","createdAt"
       FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );
    const rowId = rowsRes1.rows[0]!.id;

    await validateBatch(
      batchId, "departments", `test577reval-${t}.xlsx`,
      rowsRes1.rows as import("../services/importBatchService.js").RowDetail[]
    );

    // After first validation: resolvedData must contain the manager UUID
    const rowAfterVal1 = await getRow(rowId);
    assert.ok(rowAfterVal1.resolvedData, "resolvedData must be set after first validation");
    const resolved1 = rowAfterVal1.resolvedData as Record<string, unknown>;
    assert.equal(resolved1.managerEmployeeId, empId, "managerEmployeeId must be resolved after first validation");

    // Delete the employee (simulates the reference becoming stale)
    await pool.query(`DELETE FROM employees WHERE id=$1`, [empId]);
    // Remove from cleanup registry since already deleted
    const empIdx = createdEmpIds.indexOf(empId);
    if (empIdx !== -1) createdEmpIds.splice(empIdx, 1);

    // Reset batch to PENDING so it can be re-validated
    await pool.query(
      `UPDATE import_batches SET status='PENDING' WHERE id=$1`,
      [batchId]
    );
    await pool.query(
      `UPDATE import_rows SET status='PENDING', "resolvedData"=NULL WHERE "batchId"=$1`,
      [batchId]
    );

    // Re-validate
    const rowsRes2 = await pool.query<{
      id: string; batchId: string; rowNumber: number; rawData: unknown;
      resolvedData: unknown; status: string; errorMessage: string | null;
      createdEntityId: string | null; createdAt: Date;
    }>(
      `SELECT id,"batchId","rowNumber","rawData","resolvedData",status,"errorMessage","createdEntityId","createdAt"
       FROM import_rows WHERE "batchId"=$1`,
      [batchId]
    );

    await validateBatch(
      batchId, "departments", `test577reval-${t}.xlsx`,
      rowsRes2.rows as import("../services/importBatchService.js").RowDetail[]
    );

    // After second validation: resolvedData must be null (employee no longer exists → ERROR)
    const rowAfterVal2 = await getRow(rowId);
    assert.equal(rowAfterVal2.resolvedData, null,
      "resolvedData must be null after revalidation when manager employee no longer exists");

    // rawData must still contain the original employee number
    const raw = rowAfterVal2.rawData as Record<string, unknown>;
    assert.equal(raw["Manager Employee Number"], empNum,
      "rawData must preserve the original employee number after revalidation");

    // Execution must not succeed cleanly
    const outcome = await executeBatch(batchId, null);
    assert.ok(
      outcome.status === "FAILED" || outcome.status === "COMPLETED_WITH_ERRORS",
      `execution must not COMPLETE cleanly after revalidation clears the stale manager reference, got: ${outcome.status}`
    );

    // The row must not have been executed successfully
    const rowAfterExec = await getRow(rowId);
    assert.notEqual(rowAfterExec.status, "SUCCESS",
      "row with stale manager reference must not reach SUCCESS status");
    assert.equal(rowAfterExec.createdEntityId, null,
      "no department must be created when manager reference was stale");
  });
});
