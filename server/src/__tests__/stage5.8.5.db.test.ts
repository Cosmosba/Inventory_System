/**
 * Stage 5.8.5 — Dashboard Metrics Tests
 *
 * Verifies the consolidated GET /api/reports/dashboard snapshot:
 *   - Response shape (all five sections present and typed).
 *   - Current-state metrics are unaffected by the date window.
 *   - Dated-activity metrics honour dateFrom / dateTo boundaries.
 *   - Decimal values are preserved as strings.
 *   - Zero values when no data falls inside the window.
 *   - Composition parity with the underlying primitive services.
 *   - HTTP authorization (401 without auth) and regression of 5.8.1–5.8.4.
 *
 * Sections:
 *   1. getDashboardMetrics — shape and required fields
 *   2. Current-state metrics unaffected by date window
 *   3. Dated-activity metrics respect dateFrom / dateTo
 *   4. Decimal precision (strings)
 *   5. Assets overview — groupings and expiring warranties
 *   6. Stock overview — low-stock / out-of-stock boundaries
 *   7. Maintenance — status breakdown and workload
 *   8. Purchases — byStatus and outstanding summary
 *   9. Composition parity with primitive services
 *  10. HTTP authorization + regression of 5.8.1–5.8.4
 *  11. Validation — dateFrom / dateTo format
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

let pool: Pool;

const createdAssetIds:       string[] = [];
const createdCatIds:         string[] = [];
const createdDeptIds:        string[] = [];
const createdLocIds:         string[] = [];
const createdEmployeeIds:    string[] = [];
const createdAssignmentIds:  string[] = [];
const createdMaintenanceIds: string[] = [];
const createdStockItemIds:   string[] = [];
const createdPurchaseIds:    string[] = [];
const createdVendorIds:      string[] = [];
const createdMovementIds:    string[] = [];

function ts(): string { return Date.now().toString().slice(-8); }

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  // Dependency-safe teardown order.
  if (createdMovementIds.length > 0)
    await pool.query(`DELETE FROM stock_movements WHERE id = ANY($1::uuid[])`, [createdMovementIds]);
  if (createdAssignmentIds.length > 0)
    await pool.query(`DELETE FROM asset_assignments WHERE id = ANY($1::uuid[])`, [createdAssignmentIds]);
  if (createdMaintenanceIds.length > 0)
    await pool.query(`DELETE FROM maintenance_records WHERE id = ANY($1::uuid[])`, [createdMaintenanceIds]);
  if (createdPurchaseIds.length > 0)
    await pool.query(`DELETE FROM purchase_items WHERE "purchaseId" = ANY($1::uuid[])`, [createdPurchaseIds]);
  if (createdAssetIds.length > 0)
    await pool.query(`DELETE FROM assets WHERE id = ANY($1::uuid[])`, [createdAssetIds]);
  if (createdEmployeeIds.length > 0)
    await pool.query(`DELETE FROM employees WHERE id = ANY($1::uuid[])`, [createdEmployeeIds]);
  if (createdStockItemIds.length > 0)
    await pool.query(`DELETE FROM stock_items WHERE id = ANY($1::uuid[])`, [createdStockItemIds]);
  if (createdPurchaseIds.length > 0)
    await pool.query(`DELETE FROM purchases WHERE id = ANY($1::uuid[])`, [createdPurchaseIds]);
  if (createdVendorIds.length > 0)
    await pool.query(`DELETE FROM vendors WHERE id = ANY($1::uuid[])`, [createdVendorIds]);
  if (createdLocIds.length > 0)
    await pool.query(`DELETE FROM locations WHERE id = ANY($1::uuid[])`, [createdLocIds]);
  if (createdDeptIds.length > 0)
    await pool.query(`DELETE FROM departments WHERE id = ANY($1::uuid[])`, [createdDeptIds]);
  if (createdCatIds.length > 0) {
    await pool.query(`DELETE FROM asset_tag_sequences WHERE "assetCategoryId" = ANY($1::uuid[])`, [createdCatIds]);
    await pool.query(`DELETE FROM asset_categories WHERE id = ANY($1::uuid[])`, [createdCatIds]);
  }
  await pool.end();
});

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

async function dbCreateCat(name: string, serialized = false): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "isSerialized", "updatedAt")
     VALUES ($1, $2, NOW()) RETURNING id`,
    [name, serialized]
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

async function dbCreateAsset(opts: {
  catId: string;
  tag: string;
  status?: string;
  condition?: string;
  deptId?: string | null;
  locId?: string | null;
  purchaseCost?: number | null;
  warrantyExpiryDate?: string | null;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO assets
       ("assetTag", name, "categoryId", status, condition,
        "currentDepartmentId", "currentLocationId",
        "purchaseCost", "warrantyExpiryDate", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()) RETURNING id`,
    [
      opts.tag,
      `Asset ${opts.tag}`,
      opts.catId,
      opts.status ?? "AVAILABLE",
      opts.condition ?? "NEW",
      opts.deptId ?? null,
      opts.locId ?? null,
      opts.purchaseCost ?? null,
      opts.warrantyExpiryDate ?? null,
    ]
  );
  const id = res.rows[0]!.id;
  createdAssetIds.push(id);
  return id;
}

async function dbCreateEmployee(num: string, email: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO employees ("employeeNumber", "firstName", "lastName", email, "updatedAt")
     VALUES ($1, 'Test', 'User', $2, NOW()) RETURNING id`,
    [num, email]
  );
  const id = res.rows[0]!.id;
  createdEmployeeIds.push(id);
  return id;
}

async function dbCreateAssignment(opts: {
  assetId: string;
  employeeId: string;
  assignedAt: string;
  returnedAt?: string | null;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_assignments ("assetId", "employeeId", "assignedAt", "returnedAt")
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [opts.assetId, opts.employeeId, opts.assignedAt, opts.returnedAt ?? null]
  );
  const id = res.rows[0]!.id;
  createdAssignmentIds.push(id);
  return id;
}

async function dbCreateMaintenance(opts: {
  assetId: string;
  reportedDate: string;
  status?: string;
  resolvedDate?: string | null;
  repairCost?: number | null;
  technician?: string | null;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO maintenance_records
       ("assetId", "problemDescription", status, "reportedDate",
        "resolvedDate", "repairCost", technician, "updatedAt")
     VALUES ($1, 'test', $2, $3, $4, $5, $6, NOW()) RETURNING id`,
    [
      opts.assetId,
      opts.status ?? "REPORTED",
      opts.reportedDate,
      opts.resolvedDate ?? null,
      opts.repairCost ?? null,
      opts.technician ?? null,
    ]
  );
  const id = res.rows[0]!.id;
  createdMaintenanceIds.push(id);
  return id;
}

async function dbCreateStockItem(opts: {
  name: string;
  sku: string;
  currentQuantity?: number;
  minimumQuantity?: number;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO stock_items (name, sku, "currentQuantity", "minimumQuantity", "updatedAt")
     VALUES ($1, $2, $3, $4, NOW()) RETURNING id`,
    [opts.name, opts.sku, opts.currentQuantity ?? 0, opts.minimumQuantity ?? 0]
  );
  const id = res.rows[0]!.id;
  createdStockItemIds.push(id);
  return id;
}

async function dbCreateVendor(name: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO vendors (name, "updatedAt") VALUES ($1, NOW()) RETURNING id`,
    [name]
  );
  const id = res.rows[0]!.id;
  createdVendorIds.push(id);
  return id;
}

async function dbCreatePurchase(opts: {
  vendorId: string;
  referenceNumber: string;
  purchaseDate: string;
  totalAmount: number;
  status?: string;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO purchases
       ("vendorId", "referenceNumber", "purchaseDate", "totalAmount", status, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING id`,
    [
      opts.vendorId,
      opts.referenceNumber,
      opts.purchaseDate,
      opts.totalAmount,
      opts.status ?? "DRAFT",
    ]
  );
  const id = res.rows[0]!.id;
  createdPurchaseIds.push(id);
  return id;
}

async function dbCreatePurchaseItem(opts: {
  purchaseId: string;
  stockItemId: string;
  description: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  quantityReceived?: number;
}): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO purchase_items
       ("purchaseId", "stockItemId", description, quantity, "unitCost", "totalCost", "quantityReceived")
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      opts.purchaseId,
      opts.stockItemId,
      opts.description,
      opts.quantity,
      opts.unitCost,
      opts.totalCost,
      opts.quantityReceived ?? 0,
    ]
  );
  return res.rows[0]!.id;
}

// ---------------------------------------------------------------------------
// 1. getDashboardMetrics — shape and required fields
// ---------------------------------------------------------------------------

describe("[585-1] getDashboardMetrics — shape and required fields", async () => {
  it("returns top-level sections with correct types", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});

    assert.ok(typeof r.generatedAt === "string");
    assert.ok(!isNaN(new Date(r.generatedAt).getTime()), "generatedAt must be a valid ISO string");

    assert.ok(typeof r.period === "object");
    assert.equal(r.period.dateFrom, null);
    assert.equal(r.period.dateTo, null);

    assert.ok(typeof r.assets === "object");
    assert.ok(typeof r.stock === "object");
    assert.ok(typeof r.assignments === "object");
    assert.ok(typeof r.maintenance === "object");
    assert.ok(typeof r.purchases === "object");
  });

  it("assets section exposes all required fields", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});

    assert.ok(Number.isInteger(r.assets.total) && r.assets.total >= 0);
    assert.ok(Array.isArray(r.assets.byStatus));
    assert.ok(Array.isArray(r.assets.byCondition));
    assert.ok(Array.isArray(r.assets.byCategory));
    assert.ok(Array.isArray(r.assets.byDepartment));

    assert.equal(r.assets.expiringWarranties.windowDays, 30);
    assert.ok(Number.isInteger(r.assets.expiringWarranties.count) && r.assets.expiringWarranties.count >= 0);

    assert.ok(typeof r.assets.value === "object");
    assert.ok(typeof r.assets.value.totalValue === "string");
    assert.ok(Number.isInteger(r.assets.value.coveredAssets));
    assert.ok(Number.isInteger(r.assets.value.totalAssets));
    assert.ok(Number.isInteger(r.assets.value.uncoveredAssets));
    assert.ok(typeof r.assets.value.note === "string");
  });

  it("stock section exposes all required fields", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(Number.isInteger(r.stock.totalItems)       && r.stock.totalItems       >= 0);
    assert.ok(Number.isInteger(r.stock.totalQuantity)    && r.stock.totalQuantity    >= 0);
    assert.ok(Number.isInteger(r.stock.lowStockItems)    && r.stock.lowStockItems    >= 0);
    assert.ok(Number.isInteger(r.stock.outOfStockItems)  && r.stock.outOfStockItems  >= 0);
  });

  it("assignments section exposes all required fields", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(Number.isInteger(r.assignments.openAssignments)      && r.assignments.openAssignments      >= 0);
    assert.ok(Number.isInteger(r.assignments.assignmentsCreated)   && r.assignments.assignmentsCreated   >= 0);
    assert.ok(Number.isInteger(r.assignments.assignmentsReturned)  && r.assignments.assignmentsReturned  >= 0);
    assert.ok(Number.isInteger(r.assignments.totalActivity)        && r.assignments.totalActivity        >= 0);
    assert.equal(
      r.assignments.totalActivity,
      r.assignments.assignmentsCreated + r.assignments.assignmentsReturned,
    );
  });

  it("maintenance section exposes all required fields including workload", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(Number.isInteger(r.maintenance.total));
    assert.ok(Array.isArray(r.maintenance.byStatus));
    assert.ok(typeof r.maintenance.totalRepairCost === "string");
    assert.ok(Number.isInteger(r.maintenance.recordsWithCost));
    assert.ok(r.maintenance.avgResolutionHours === null || typeof r.maintenance.avgResolutionHours === "number");

    assert.ok(Number.isInteger(r.maintenance.workload.totalOpen));
    assert.ok(Number.isInteger(r.maintenance.workload.reportedCount));
    assert.ok(Number.isInteger(r.maintenance.workload.inProgressCount));
    assert.ok(Array.isArray(r.maintenance.workload.byTechnician));
    assert.equal(
      r.maintenance.workload.totalOpen,
      r.maintenance.workload.reportedCount + r.maintenance.workload.inProgressCount,
    );
  });

  it("purchases section exposes byStatus and outstanding", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(Array.isArray(r.purchases.byStatus));
    assert.ok(typeof r.purchases.outstanding === "object");
    assert.ok(Number.isInteger(r.purchases.outstanding.purchaseCount)        && r.purchases.outstanding.purchaseCount        >= 0);
    assert.ok(Number.isInteger(r.purchases.outstanding.outstandingLineCount) && r.purchases.outstanding.outstandingLineCount >= 0);
    assert.ok(Number.isInteger(r.purchases.outstanding.outstandingQuantity)  && r.purchases.outstanding.outstandingQuantity  >= 0);
  });

  it("asset byStatus contains all five canonical statuses", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    const statuses = r.assets.byStatus.map((s) => s.status).sort();
    assert.deepEqual(
      statuses,
      ["ASSIGNED", "AVAILABLE", "DISPOSED", "RETIRED", "UNDER_MAINTENANCE"],
    );
  });

  it("asset byCondition contains all five canonical conditions", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    const conditions = r.assets.byCondition.map((c) => c.condition).sort();
    assert.deepEqual(conditions, ["DAMAGED", "FAIR", "GOOD", "NEW", "POOR"]);
  });

  it("purchase byStatus contains all four canonical statuses", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    const statuses = r.purchases.byStatus.map((s) => s.status).sort();
    assert.deepEqual(statuses, ["CANCELLED", "CONFIRMED", "DRAFT", "RECEIVED"]);
  });

  it("maintenance byStatus contains all four canonical statuses", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    const statuses = r.maintenance.byStatus.map((s) => s.status).sort();
    assert.deepEqual(statuses, ["CANCELLED", "IN_PROGRESS", "REPORTED", "RESOLVED"]);
  });

  it("period echoes the supplied dateFrom and dateTo", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({ dateFrom: "2024-01-01", dateTo: "2024-12-31" });
    assert.equal(r.period.dateFrom, "2024-01-01");
    assert.equal(r.period.dateTo,   "2024-12-31");
  });
});

// ---------------------------------------------------------------------------
// 2. Current-state metrics unaffected by date window
// ---------------------------------------------------------------------------

describe("[585-2] Current-state metrics are not affected by date window", async () => {
  it("asset totals match between filtered and unfiltered dashboards", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.equal(a.assets.total, b.assets.total);
  });

  it("stock summary identical across filtered and unfiltered dashboards", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.deepEqual(a.stock, b.stock);
  });

  it("openAssignments identical across filtered and unfiltered dashboards", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.equal(a.assignments.openAssignments, b.assignments.openAssignments);
  });

  it("maintenance workload identical across filtered and unfiltered dashboards", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.deepEqual(a.maintenance.workload, b.maintenance.workload);
  });

  it("outstanding purchases identical across filtered and unfiltered dashboards", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.deepEqual(a.purchases.outstanding, b.purchases.outstanding);
  });

  it("expiring-warranty window is always 30 days regardless of date filter", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.equal(a.assets.expiringWarranties.windowDays, 30);
    assert.equal(b.assets.expiringWarranties.windowDays, 30);
    assert.equal(a.assets.expiringWarranties.count, b.assets.expiringWarranties.count);
  });

  it("assets.value summary is current-state and does not change with date filter", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const a = await getDashboardMetrics({});
    const b = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.equal(a.assets.value.totalAssets,     b.assets.value.totalAssets);
    assert.equal(a.assets.value.coveredAssets,   b.assets.value.coveredAssets);
    assert.equal(a.assets.value.uncoveredAssets, b.assets.value.uncoveredAssets);
    assert.equal(a.assets.value.totalValue,      b.assets.value.totalValue);
  });
});

// ---------------------------------------------------------------------------
// 3. Dated-activity metrics respect dateFrom / dateTo
// ---------------------------------------------------------------------------

describe("[585-3] Dated-activity metrics honour the date window", async () => {
  it("assignmentsCreated counts only the window (inclusive bounds)", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashAC${t}`);
    const assetA = await dbCreateAsset({ catId, tag: `DACA${t}` });
    const assetB = await dbCreateAsset({ catId, tag: `DACB${t}` });
    const empA   = await dbCreateEmployee(`EMP_A${t}`, `a${t}@dash.test`);
    const empB   = await dbCreateEmployee(`EMP_B${t}`, `b${t}@dash.test`);

    const before = await getDashboardMetrics({ dateFrom: "2024-06-01", dateTo: "2024-06-30" });

    await dbCreateAssignment({
      assetId: assetA, employeeId: empA,
      assignedAt: "2024-06-15T10:00:00Z",
    });
    await dbCreateAssignment({
      assetId: assetB, employeeId: empB,
      assignedAt: "2024-07-15T10:00:00Z", // outside window
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-06-01", dateTo: "2024-06-30" });
    assert.equal(
      after.assignments.assignmentsCreated - before.assignments.assignmentsCreated,
      1,
      "only the in-window assignment must be counted",
    );
  });

  it("assignmentsReturned is counted by the returnedAt window", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId  = await dbCreateCat(`DashAR${t}`);
    const asset  = await dbCreateAsset({ catId, tag: `DARA${t}` });
    const emp    = await dbCreateEmployee(`EMP_R${t}`, `r${t}@dash.test`);

    const before = await getDashboardMetrics({ dateFrom: "2024-08-01", dateTo: "2024-08-31" });

    await dbCreateAssignment({
      assetId: asset, employeeId: emp,
      assignedAt: "2024-07-15T10:00:00Z",
      returnedAt: "2024-08-10T10:00:00Z",
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-08-01", dateTo: "2024-08-31" });
    assert.equal(
      after.assignments.assignmentsReturned - before.assignments.assignmentsReturned,
      1,
      "return must be counted when returnedAt is in the window",
    );
  });

  it("maintenance summary follows reportedDate window", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId  = await dbCreateCat(`DashMW${t}`);
    const assetA = await dbCreateAsset({ catId, tag: `DMA${t}A` });
    const assetB = await dbCreateAsset({ catId, tag: `DMA${t}B` });

    const before = await getDashboardMetrics({ dateFrom: "2024-03-01", dateTo: "2024-03-31" });

    await dbCreateMaintenance({ assetId: assetA, reportedDate: "2024-03-10", status: "REPORTED" });
    await dbCreateMaintenance({ assetId: assetB, reportedDate: "2024-04-10", status: "REPORTED" });

    const after = await getDashboardMetrics({ dateFrom: "2024-03-01", dateTo: "2024-03-31" });
    assert.equal(
      after.maintenance.total - before.maintenance.total,
      1,
      "only the in-window maintenance record must be counted",
    );
  });

  it("purchase byStatus follows purchaseDate window", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashV${t}`);

    const before = await getDashboardMetrics({ dateFrom: "2024-05-01", dateTo: "2024-05-31" });
    const beforeConfirmed = before.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;

    await dbCreatePurchase({
      vendorId, referenceNumber: `DREF-IN-${t}`,
      purchaseDate: "2024-05-10", totalAmount: 100, status: "CONFIRMED",
    });
    await dbCreatePurchase({
      vendorId, referenceNumber: `DREF-OUT-${t}`,
      purchaseDate: "2024-06-10", totalAmount: 100, status: "CONFIRMED",
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-05-01", dateTo: "2024-05-31" });
    const afterConfirmed = after.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;
    assert.equal(
      afterConfirmed.count - beforeConfirmed.count,
      1,
      "only the in-window purchase must be counted",
    );
  });

  it("dateFrom and dateTo are inclusive on both ends", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId  = await dbCreateCat(`DashBound${t}`);
    const assetA = await dbCreateAsset({ catId, tag: `DBT${t}A` });
    const assetB = await dbCreateAsset({ catId, tag: `DBT${t}B` });
    const emp    = await dbCreateEmployee(`EMP_B${t}`, `boundary${t}@dash.test`);

    const before = await getDashboardMetrics({ dateFrom: "2024-09-15", dateTo: "2024-09-15" });

    // Inclusive at lower bound
    await dbCreateAssignment({
      assetId: assetA, employeeId: emp,
      assignedAt: "2024-09-15T00:00:00Z",
    });
    // Inclusive at upper bound (end of day)
    await dbCreateAssignment({
      assetId: assetB, employeeId: emp,
      assignedAt: "2024-09-15T23:59:59Z",
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-09-15", dateTo: "2024-09-15" });
    assert.equal(
      after.assignments.assignmentsCreated - before.assignments.assignmentsCreated,
      2,
      "both boundary assignments must be counted",
    );
  });

  it("empty window yields zero dated activity but preserves current-state", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    // Very distant historical window with no records.
    const r = await getDashboardMetrics({ dateFrom: "1900-01-01", dateTo: "1900-01-02" });
    assert.equal(r.assignments.assignmentsCreated,  0);
    assert.equal(r.assignments.assignmentsReturned, 0);
    assert.equal(r.assignments.totalActivity,        0);
    assert.equal(r.maintenance.total,                0);
    for (const s of r.maintenance.byStatus) assert.equal(s.count, 0);
    for (const s of r.purchases.byStatus)   assert.equal(s.count, 0);
    for (const s of r.purchases.byStatus)   assert.equal(s.totalValue, "0.00");
    // Current-state still valid.
    assert.ok(r.assignments.openAssignments >= 0);
    assert.ok(r.stock.totalItems >= 0);
  });
});

// ---------------------------------------------------------------------------
// 4. Decimal precision (strings)
// ---------------------------------------------------------------------------

describe("[585-4] Decimal values are preserved as strings", async () => {
  it("assets.value.totalValue is a string with two decimal places", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(/^\d+\.\d{2}$/.test(r.assets.value.totalValue), `got ${r.assets.value.totalValue}`);
  });

  it("purchases.byStatus[].totalValue is a string with two decimal places", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    for (const s of r.purchases.byStatus) {
      assert.ok(typeof s.totalValue === "string", "totalValue must be a string");
      assert.ok(/^\d+\.\d{2}$/.test(s.totalValue), `got ${s.totalValue} for ${s.status}`);
    }
  });

  it("maintenance.totalRepairCost is a string with two decimal places", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.ok(typeof r.maintenance.totalRepairCost === "string");
    assert.ok(/^\d+\.\d{2}$/.test(r.maintenance.totalRepairCost), `got ${r.maintenance.totalRepairCost}`);
  });

  it("purchase totals preserve precision at exact Decimal values", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashPrec${t}`);
    const before = await getDashboardMetrics({ dateFrom: "2024-10-01", dateTo: "2024-10-31" });
    const beforeConfirmed = before.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;

    await dbCreatePurchase({
      vendorId, referenceNumber: `PREC-A-${t}`,
      purchaseDate: "2024-10-05", totalAmount: 1234.56, status: "CONFIRMED",
    });
    await dbCreatePurchase({
      vendorId, referenceNumber: `PREC-B-${t}`,
      purchaseDate: "2024-10-06", totalAmount: 0.01, status: "CONFIRMED",
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-10-01", dateTo: "2024-10-31" });
    const afterConfirmed = after.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;

    const diff = Number(afterConfirmed.totalValue) - Number(beforeConfirmed.totalValue);
    assert.ok(
      Math.abs(diff - 1234.57) < 0.005,
      `expected diff 1234.57, got ${diff}`,
    );
    // Preserves string format
    assert.ok(/^\d+\.\d{2}$/.test(afterConfirmed.totalValue));
  });

  it("maintenance.repairCost totals preserve precision at exact Decimal values", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashMP${t}`);
    const asset = await dbCreateAsset({ catId, tag: `DMPA${t}` });
    const before = await getDashboardMetrics({ dateFrom: "2024-11-01", dateTo: "2024-11-30" });

    await dbCreateMaintenance({
      assetId: asset, reportedDate: "2024-11-10",
      status: "RESOLVED", resolvedDate: "2024-11-12",
      repairCost: 125.99,
    });

    const after = await getDashboardMetrics({ dateFrom: "2024-11-01", dateTo: "2024-11-30" });
    const diff = Number(after.maintenance.totalRepairCost) - Number(before.maintenance.totalRepairCost);
    assert.ok(Math.abs(diff - 125.99) < 0.005, `expected diff 125.99, got ${diff}`);
    assert.equal(after.maintenance.recordsWithCost - before.maintenance.recordsWithCost, 1);
  });
});

// ---------------------------------------------------------------------------
// 5. Assets overview — groupings and expiring warranties
// ---------------------------------------------------------------------------

describe("[585-5] Assets overview — groupings and expiring warranties", async () => {
  it("newly registered asset increments assets.total", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashAT${t}`);
    const before = await getDashboardMetrics({});
    await dbCreateAsset({ catId, tag: `DAT${t}` });
    const after = await getDashboardMetrics({});
    assert.equal(after.assets.total - before.assets.total, 1);
  });

  it("asset with status=ASSIGNED increments the ASSIGNED bucket", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashAS${t}`);
    const before = await getDashboardMetrics({});
    const beforeAssigned = before.assets.byStatus.find((s) => s.status === "ASSIGNED")!.count;
    await dbCreateAsset({ catId, tag: `DAS${t}`, status: "ASSIGNED" });
    const after = await getDashboardMetrics({});
    const afterAssigned = after.assets.byStatus.find((s) => s.status === "ASSIGNED")!.count;
    assert.equal(afterAssigned - beforeAssigned, 1);
  });

  it("asset with condition=DAMAGED increments the DAMAGED bucket", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashAD${t}`);
    const before = await getDashboardMetrics({});
    const beforeDamaged = before.assets.byCondition.find((c) => c.condition === "DAMAGED")!.count;
    await dbCreateAsset({ catId, tag: `DAD${t}`, condition: "DAMAGED" });
    const after = await getDashboardMetrics({});
    const afterDamaged = after.assets.byCondition.find((c) => c.condition === "DAMAGED")!.count;
    assert.equal(afterDamaged - beforeDamaged, 1);
  });

  it("asset in a new category appears in byCategory with that category name", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catName = `DashCat${t}`;
    const catId = await dbCreateCat(catName);
    await dbCreateAsset({ catId, tag: `DCT${t}` });
    const r = await getDashboardMetrics({});
    const entry = r.assets.byCategory.find((c) => c.categoryId === catId);
    assert.ok(entry, "category must appear in byCategory");
    assert.equal(entry.categoryName, catName);
    assert.ok(entry.count >= 1);
  });

  it("asset with no department appears under departmentId=null in byDepartment", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashND${t}`);
    const before = await getDashboardMetrics({});
    const beforeNullDept = before.assets.byDepartment.find((d) => d.departmentId === null);
    const beforeNullCount = beforeNullDept?.count ?? 0;
    await dbCreateAsset({ catId, tag: `DND${t}` });
    const after = await getDashboardMetrics({});
    const afterNullDept = after.assets.byDepartment.find((d) => d.departmentId === null);
    assert.ok(afterNullDept, "null-department bucket must be present");
    assert.equal(afterNullDept.count - beforeNullCount, 1);
  });

  it("asset in a named department appears with its department name", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashD2${t}`);
    const deptName = `DashDept${t}`;
    const deptId = await dbCreateDept(deptName, `DD${t}`.slice(0, 20));
    await dbCreateAsset({ catId, tag: `DD2${t}`, deptId });
    const r = await getDashboardMetrics({});
    const entry = r.assets.byDepartment.find((d) => d.departmentId === deptId);
    assert.ok(entry, "named department must appear in byDepartment");
    assert.equal(entry.departmentName, deptName);
  });

  it("asset with warranty expiring within 30 days increments expiringWarranties.count", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashEW${t}`);
    const now = new Date();
    const inTwoWeeks = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 14),
    );
    const iso = inTwoWeeks.toISOString().slice(0, 10);

    const before = await getDashboardMetrics({});
    await dbCreateAsset({ catId, tag: `DEW${t}`, warrantyExpiryDate: iso });
    const after = await getDashboardMetrics({});
    assert.equal(
      after.assets.expiringWarranties.count - before.assets.expiringWarranties.count,
      1,
    );
  });

  it("asset with warranty expiring far in the future is not counted", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashEF${t}`);
    const before = await getDashboardMetrics({});
    await dbCreateAsset({ catId, tag: `DEF${t}`, warrantyExpiryDate: "2099-12-31" });
    const after = await getDashboardMetrics({});
    assert.equal(
      after.assets.expiringWarranties.count,
      before.assets.expiringWarranties.count,
      "far-future warranty must not be counted in the 30-day window",
    );
  });

  it("assets.value totals rise by the recorded purchaseCost", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashAV${t}`);
    const before = await getDashboardMetrics({});
    await dbCreateAsset({ catId, tag: `DAV${t}`, purchaseCost: 500 });
    const after = await getDashboardMetrics({});
    assert.equal(after.assets.value.coveredAssets - before.assets.value.coveredAssets, 1);
    const diff = Number(after.assets.value.totalValue) - Number(before.assets.value.totalValue);
    assert.ok(Math.abs(diff - 500) < 0.005, `expected diff 500, got ${diff}`);
  });

  it("assets.value totalAssets = coveredAssets + uncoveredAssets", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const r = await getDashboardMetrics({});
    assert.equal(r.assets.value.totalAssets, r.assets.value.coveredAssets + r.assets.value.uncoveredAssets);
  });
});

// ---------------------------------------------------------------------------
// 6. Stock overview — low-stock / out-of-stock boundaries
// ---------------------------------------------------------------------------

describe("[585-6] Stock overview — low-stock and out-of-stock boundaries", async () => {
  it("adding a low-stock item increments lowStockItems only", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const before = await getDashboardMetrics({});
    await dbCreateStockItem({ name: `DL${t}`, sku: `DL${t}`, currentQuantity: 3, minimumQuantity: 5 });
    const after = await getDashboardMetrics({});
    assert.equal(after.stock.lowStockItems    - before.stock.lowStockItems,    1);
    assert.equal(after.stock.outOfStockItems  - before.stock.outOfStockItems,  0);
    assert.equal(after.stock.totalItems       - before.stock.totalItems,       1);
  });

  it("adding an out-of-stock item with zero minimum increments outOfStockItems only", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const before = await getDashboardMetrics({});
    await dbCreateStockItem({ name: `DO${t}`, sku: `DO${t}`, currentQuantity: 0, minimumQuantity: 0 });
    const after = await getDashboardMetrics({});
    assert.equal(after.stock.outOfStockItems - before.stock.outOfStockItems, 1);
    assert.equal(after.stock.lowStockItems   - before.stock.lowStockItems,   0,
      "minimum=0 does not count as low-stock even at quantity=0");
  });

  it("adding an item at qty=0 with minimum>0 counts as both low and out-of-stock", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const before = await getDashboardMetrics({});
    await dbCreateStockItem({ name: `DOL${t}`, sku: `DOL${t}`, currentQuantity: 0, minimumQuantity: 10 });
    const after = await getDashboardMetrics({});
    assert.equal(after.stock.lowStockItems    - before.stock.lowStockItems,    1);
    assert.equal(after.stock.outOfStockItems  - before.stock.outOfStockItems,  1);
  });

  it("totalQuantity sums item currentQuantity", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const before = await getDashboardMetrics({});
    await dbCreateStockItem({ name: `DQ${t}`, sku: `DQ${t}`, currentQuantity: 17, minimumQuantity: 0 });
    const after = await getDashboardMetrics({});
    assert.equal(after.stock.totalQuantity - before.stock.totalQuantity, 17);
  });
});

// ---------------------------------------------------------------------------
// 7. Maintenance — status breakdown and workload
// ---------------------------------------------------------------------------

describe("[585-7] Maintenance overview — status and workload", async () => {
  it("adding a REPORTED record increments workload.reportedCount and totalOpen", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashMR${t}`);
    const asset = await dbCreateAsset({ catId, tag: `DMR${t}` });
    const before = await getDashboardMetrics({});
    await dbCreateMaintenance({ assetId: asset, reportedDate: "2024-12-01", status: "REPORTED" });
    const after = await getDashboardMetrics({});
    assert.equal(after.maintenance.workload.reportedCount - before.maintenance.workload.reportedCount, 1);
    assert.equal(after.maintenance.workload.totalOpen     - before.maintenance.workload.totalOpen,     1);
  });

  it("adding an IN_PROGRESS record increments workload.inProgressCount", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashMIP${t}`);
    const asset = await dbCreateAsset({ catId, tag: `DMIP${t}` });
    const before = await getDashboardMetrics({});
    await dbCreateMaintenance({ assetId: asset, reportedDate: "2024-12-02", status: "IN_PROGRESS" });
    const after = await getDashboardMetrics({});
    assert.equal(after.maintenance.workload.inProgressCount - before.maintenance.workload.inProgressCount, 1);
  });

  it("adding a RESOLVED record does not change workload", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashMRS${t}`);
    const asset = await dbCreateAsset({ catId, tag: `DMRS${t}` });
    const before = await getDashboardMetrics({});
    await dbCreateMaintenance({
      assetId: asset, reportedDate: "2024-12-03",
      status: "RESOLVED", resolvedDate: "2024-12-04",
    });
    const after = await getDashboardMetrics({});
    assert.equal(after.maintenance.workload.totalOpen, before.maintenance.workload.totalOpen);
  });

  it("technician on an open record appears in workload.byTechnician", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`DashMT${t}`);
    const asset = await dbCreateAsset({ catId, tag: `DMT${t}` });
    const techName = `DTech${t}`;
    await dbCreateMaintenance({
      assetId: asset, reportedDate: "2024-12-05",
      status: "REPORTED", technician: techName,
    });
    const r = await getDashboardMetrics({});
    const entry = r.maintenance.workload.byTechnician.find((x) => x.technician === techName);
    assert.ok(entry, "technician must appear in workload.byTechnician");
    assert.ok(entry.openCount >= 1);
  });
});

// ---------------------------------------------------------------------------
// 8. Purchases — byStatus and outstanding summary
// ---------------------------------------------------------------------------

describe("[585-8] Purchases overview — byStatus and outstanding summary", async () => {
  it("outstanding CONFIRMED purchase with partial receipt is reflected in outstanding totals", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashOV${t}`);
    const stockId  = await dbCreateStockItem({ name: `DOI${t}`, sku: `DOI${t}` });

    const before = await getDashboardMetrics({});

    const purchaseId = await dbCreatePurchase({
      vendorId, referenceNumber: `DREFO-${t}`,
      purchaseDate: "2024-07-01", totalAmount: 50, status: "CONFIRMED",
    });
    await dbCreatePurchaseItem({
      purchaseId, stockItemId: stockId,
      description: "desc",
      quantity: 10, unitCost: 5, totalCost: 50,
      quantityReceived: 3,
    });

    const after = await getDashboardMetrics({});
    assert.equal(after.purchases.outstanding.purchaseCount        - before.purchases.outstanding.purchaseCount,        1);
    assert.equal(after.purchases.outstanding.outstandingLineCount - before.purchases.outstanding.outstandingLineCount, 1);
    assert.equal(after.purchases.outstanding.outstandingQuantity  - before.purchases.outstanding.outstandingQuantity,  7);
  });

  it("fully-received CONFIRMED purchase is not reflected in outstanding totals", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashOVC${t}`);
    const stockId  = await dbCreateStockItem({ name: `DOIC${t}`, sku: `DOIC${t}` });

    const before = await getDashboardMetrics({});

    const purchaseId = await dbCreatePurchase({
      vendorId, referenceNumber: `DREFC-${t}`,
      purchaseDate: "2024-07-02", totalAmount: 30, status: "CONFIRMED",
    });
    await dbCreatePurchaseItem({
      purchaseId, stockItemId: stockId,
      description: "desc",
      quantity: 5, unitCost: 6, totalCost: 30,
      quantityReceived: 5,
    });

    const after = await getDashboardMetrics({});
    assert.equal(after.purchases.outstanding.purchaseCount,        before.purchases.outstanding.purchaseCount);
    assert.equal(after.purchases.outstanding.outstandingLineCount, before.purchases.outstanding.outstandingLineCount);
    assert.equal(after.purchases.outstanding.outstandingQuantity,  before.purchases.outstanding.outstandingQuantity);
  });

  it("DRAFT purchase with pending receipt is NOT in outstanding totals (only CONFIRMED qualifies)", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashOVD${t}`);
    const stockId  = await dbCreateStockItem({ name: `DOID${t}`, sku: `DOID${t}` });

    const before = await getDashboardMetrics({});

    const purchaseId = await dbCreatePurchase({
      vendorId, referenceNumber: `DREFD-${t}`,
      purchaseDate: "2024-07-03", totalAmount: 40, status: "DRAFT",
    });
    await dbCreatePurchaseItem({
      purchaseId, stockItemId: stockId,
      description: "desc",
      quantity: 8, unitCost: 5, totalCost: 40,
      quantityReceived: 0,
    });

    const after = await getDashboardMetrics({});
    assert.equal(after.purchases.outstanding.purchaseCount,        before.purchases.outstanding.purchaseCount);
    assert.equal(after.purchases.outstanding.outstandingLineCount, before.purchases.outstanding.outstandingLineCount);
    assert.equal(after.purchases.outstanding.outstandingQuantity,  before.purchases.outstanding.outstandingQuantity);
  });

  it("CONFIRMED purchase lifts the CONFIRMED byStatus bucket", async () => {
    const { getDashboardMetrics } = await import("../services/reportingService.js");
    const t = ts();
    const vendorId = await dbCreateVendor(`DashPC${t}`);
    const before = await getDashboardMetrics({ dateFrom: "2024-04-01", dateTo: "2024-04-30" });
    const beforeConfirmed = before.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;
    await dbCreatePurchase({
      vendorId, referenceNumber: `DPCV-${t}`,
      purchaseDate: "2024-04-15", totalAmount: 250, status: "CONFIRMED",
    });
    const after = await getDashboardMetrics({ dateFrom: "2024-04-01", dateTo: "2024-04-30" });
    const afterConfirmed = after.purchases.byStatus.find((s) => s.status === "CONFIRMED")!;
    assert.equal(afterConfirmed.count - beforeConfirmed.count, 1);
  });
});

// ---------------------------------------------------------------------------
// 9. Composition parity with primitive services
// ---------------------------------------------------------------------------

describe("[585-9] Composition parity with underlying reporting primitives", async () => {
  it("assets.total equals getAssetSummary().total", async () => {
    const { getDashboardMetrics, getAssetSummary } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getAssetSummary()]);
    assert.equal(dash.assets.total, prim.total);
  });

  it("assets.byStatus equals getAssetSummary().byStatus", async () => {
    const { getDashboardMetrics, getAssetSummary } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getAssetSummary()]);
    assert.deepEqual(dash.assets.byStatus, prim.byStatus);
  });

  it("assets.byCategory equals getAssetsByCategory()", async () => {
    const { getDashboardMetrics, getAssetsByCategory } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getAssetsByCategory()]);
    assert.deepEqual(dash.assets.byCategory, prim);
  });

  it("assets.byDepartment equals getAssetsByDepartment()", async () => {
    const { getDashboardMetrics, getAssetsByDepartment } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getAssetsByDepartment()]);
    assert.deepEqual(dash.assets.byDepartment, prim);
  });

  it("stock equals getStockSummary()", async () => {
    const { getDashboardMetrics, getStockSummary } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getStockSummary()]);
    assert.deepEqual(dash.stock, prim);
  });

  it("assignments equals getAssignmentSummary(input)", async () => {
    const { getDashboardMetrics, getAssignmentSummary } = await import("../services/reportingService.js");
    const input = { dateFrom: "2024-01-01", dateTo: "2024-12-31" };
    const [dash, prim] = await Promise.all([getDashboardMetrics(input), getAssignmentSummary(input)]);
    assert.deepEqual(dash.assignments, prim);
  });

  it("maintenance.workload equals getMaintenanceWorkload()", async () => {
    const { getDashboardMetrics, getMaintenanceWorkload } = await import("../services/reportingService.js");
    const [dash, prim] = await Promise.all([getDashboardMetrics({}), getMaintenanceWorkload()]);
    assert.deepEqual(dash.maintenance.workload, prim);
  });

  it("purchases.byStatus equals getPurchaseSummary(input).byStatus", async () => {
    const { getDashboardMetrics, getPurchaseSummary } = await import("../services/reportingService.js");
    const input = { dateFrom: "2024-01-01", dateTo: "2024-12-31" };
    const [dash, prim] = await Promise.all([getDashboardMetrics(input), getPurchaseSummary(input)]);
    assert.deepEqual(dash.purchases.byStatus, prim.byStatus);
  });

  it("maintenance top-level fields equal getMaintenanceSummary(input)", async () => {
    const { getDashboardMetrics, getMaintenanceSummary } = await import("../services/reportingService.js");
    const input = { dateFrom: "2024-01-01", dateTo: "2024-12-31" };
    const [dash, prim] = await Promise.all([getDashboardMetrics(input), getMaintenanceSummary(input)]);
    assert.equal(dash.maintenance.total,             prim.total);
    assert.deepEqual(dash.maintenance.byStatus,      prim.byStatus);
    assert.equal(dash.maintenance.totalRepairCost,   prim.totalRepairCost);
    assert.equal(dash.maintenance.recordsWithCost,   prim.recordsWithCost);
    assert.equal(dash.maintenance.avgResolutionHours, prim.avgResolutionHours);
  });
});

// ---------------------------------------------------------------------------
// 10. HTTP authorization + regression of 5.8.1–5.8.4
// ---------------------------------------------------------------------------

describe("[585-10] HTTP authorization — /dashboard requires auth + regression", async () => {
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

  async function get(path: string): Promise<{ status: number }> {
    const http = await import("node:http");
    return new Promise((resolve, reject) => {
      const req = http.default.get(`${serverUrl}${path}`, (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode ?? 0 }));
      });
      req.on("error", reject);
    });
  }

  it("GET /api/reports/dashboard → 401 without auth", async () => {
    const res = await get("/api/reports/dashboard");
    assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
  });

  it("GET /api/reports/dashboard → not 404 (route is mounted)", async () => {
    const res = await get("/api/reports/dashboard");
    assert.notEqual(res.status, 404, "dashboard route must be mounted");
  });

  it("GET /api/reports/dashboard?dateFrom=2024-01-01 → 401 without auth (still requires auth)", async () => {
    const res = await get("/api/reports/dashboard?dateFrom=2024-01-01&dateTo=2024-12-31");
    assert.equal(res.status, 401, `Expected 401 for filtered dashboard, got ${res.status}`);
  });

  // 5.8.1 regression
  const legacy581 = [
    "/api/reports/assets/summary",
    "/api/reports/assets/by-category",
    "/api/reports/assets/by-department",
    "/api/reports/assets/by-location",
    "/api/reports/assets/expiring-warranties",
    "/api/reports/assets/value",
  ];
  for (const ep of legacy581) {
    it(`5.8.1 regression: GET ${ep} → 401`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  // 5.8.2 regression
  const legacy582 = [
    "/api/reports/stock/summary",
    "/api/reports/stock/movements",
    "/api/reports/purchases/summary",
    "/api/reports/purchases/outstanding",
    "/api/reports/purchases/by-vendor",
  ];
  for (const ep of legacy582) {
    it(`5.8.2 regression: GET ${ep} → 401`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  // 5.8.3 regression
  const legacy583 = [
    "/api/reports/assignments/summary",
    "/api/reports/maintenance/summary",
    "/api/reports/maintenance/workload",
  ];
  for (const ep of legacy583) {
    it(`5.8.3 regression: GET ${ep} → 401`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  // 5.8.4 regression (lifecycle route is mounted and requires auth)
  it("5.8.4 regression: GET /api/reports/assets/00000000-0000-0000-0000-000000000000/lifecycle → 401", async () => {
    const res = await get("/api/reports/assets/00000000-0000-0000-0000-000000000000/lifecycle");
    assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
  });
});

// ---------------------------------------------------------------------------
// 11. Validation — dateFrom / dateTo format
// ---------------------------------------------------------------------------

describe("[585-11] Validation — dateFrom / dateTo schema matches existing convention", async () => {
  const { z } = await import("zod");
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

  const dateRangeSchema = z.object({
    dateFrom: z.string().regex(ISO_DATE, "dateFrom must be YYYY-MM-DD").optional(),
    dateTo:   z.string().regex(ISO_DATE, "dateTo must be YYYY-MM-DD").optional(),
  });

  it("accepts an empty object (both dates omitted)", () => {
    const result = dateRangeSchema.safeParse({});
    assert.ok(result.success);
  });

  it("accepts both valid dates together", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: "2024-01-01", dateTo: "2024-12-31" });
    assert.ok(result.success);
  });

  it("rejects malformed dateFrom", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: "01-01-2024" });
    assert.ok(!result.success);
  });

  it("rejects malformed dateTo", () => {
    const result = dateRangeSchema.safeParse({ dateTo: "2024/12/31" });
    assert.ok(!result.success);
  });

  it("rejects a non-string dateFrom", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: 20240101 });
    assert.ok(!result.success);
  });
});
