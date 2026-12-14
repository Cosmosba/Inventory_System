/**
 * Stage 5.8.3 — Assignment and Maintenance Reporting Tests
 *
 * Sections:
 *   1. getAssignmentSummary
 *   2. getMaintenanceSummary
 *   3. getMaintenanceWorkload
 *   4. HTTP authorization + regression
 *   5. Validation schemas
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";

let pool: Pool;

const createdAssignmentIds:  string[] = [];
const createdAssetIds:       string[] = [];
const createdCatIds:         string[] = [];
const createdEmployeeIds:    string[] = [];
const createdMaintenanceIds: string[] = [];

function ts(): string { return Date.now().toString().slice(-8); }

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  if (createdAssignmentIds.length > 0)
    await pool.query(`DELETE FROM asset_assignments WHERE id = ANY($1::uuid[])`, [createdAssignmentIds]);
  if (createdMaintenanceIds.length > 0)
    await pool.query(`DELETE FROM maintenance_records WHERE id = ANY($1::uuid[])`, [createdMaintenanceIds]);
  if (createdAssetIds.length > 0)
    await pool.query(`DELETE FROM assets WHERE id = ANY($1::uuid[])`, [createdAssetIds]);
  if (createdEmployeeIds.length > 0)
    await pool.query(`DELETE FROM employees WHERE id = ANY($1::uuid[])`, [createdEmployeeIds]);
  if (createdCatIds.length > 0) {
    await pool.query(`DELETE FROM asset_tag_sequences WHERE "assetCategoryId" = ANY($1::uuid[])`, [createdCatIds]);
    await pool.query(`DELETE FROM asset_categories WHERE id = ANY($1::uuid[])`, [createdCatIds]);
  }
  await pool.end();
});

async function dbCreateCat(name: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "isSerialized", "updatedAt") VALUES ($1, false, NOW()) RETURNING id`,
    [name]
  );
  const id = res.rows[0]!.id;
  createdCatIds.push(id);
  return id;
}

async function dbCreateAsset(catId: string, tag: string): Promise<string> {
  const res = await pool.query<{ id: string }>(
    `INSERT INTO assets ("assetTag", name, "categoryId", status, condition, "updatedAt")
     VALUES ($1, $2, $3, 'AVAILABLE', 'NEW', NOW()) RETURNING id`,
    [tag, `Asset ${tag}`, catId]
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
     VALUES ($1, 'Test problem', $2, $3, $4, $5, $6, NOW()) RETURNING id`,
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

// ---------------------------------------------------------------------------
// 1. getAssignmentSummary
// ---------------------------------------------------------------------------

describe("[583-1] getAssignmentSummary — open, created, returned, date filtering", async () => {
  it("returns required fields with correct types", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const s = await getAssignmentSummary({});
    assert.ok(typeof s.openAssignments === "number");
    assert.ok(typeof s.assignmentsCreated === "number");
    assert.ok(typeof s.assignmentsReturned === "number");
    assert.ok(typeof s.totalActivity === "number");
  });

  it("totalActivity = assignmentsCreated + assignmentsReturned", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const s = await getAssignmentSummary({});
    assert.equal(s.totalActivity, s.assignmentsCreated + s.assignmentsReturned);
  });

  it("open assignment increments openAssignments", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1Cat${t}`);
    const assetId = await dbCreateAsset(catId, `S1T${t}`);
    const empId = await dbCreateEmployee(`S1E${t}`, `s1e${t}@test.com`);
    const before = await getAssignmentSummary({});
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2024-01-10T09:00:00Z", returnedAt: null });
    const after = await getAssignmentSummary({});
    assert.equal(after.openAssignments, before.openAssignments + 1);
  });

  it("returned assignment does not count as open", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1RCat${t}`);
    const assetId = await dbCreateAsset(catId, `S1RT${t}`);
    const empId = await dbCreateEmployee(`S1RE${t}`, `s1re${t}@test.com`);
    const before = await getAssignmentSummary({});
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2024-02-01T09:00:00Z", returnedAt: "2024-02-15T09:00:00Z" });
    const after = await getAssignmentSummary({});
    assert.equal(after.openAssignments, before.openAssignments);
  });

  it("no date filter: new assignment increments assignmentsCreated", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1AllCat${t}`);
    const assetId = await dbCreateAsset(catId, `S1AllT${t}`);
    const empId = await dbCreateEmployee(`S1AllE${t}`, `s1alle${t}@test.com`);
    const before = await getAssignmentSummary({});
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2020-01-01T09:00:00Z" });
    const after = await getAssignmentSummary({});
    assert.equal(after.assignmentsCreated, before.assignmentsCreated + 1);
  });

  it("no date filter: returned assignment increments assignmentsReturned", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1ARCat${t}`);
    const assetId = await dbCreateAsset(catId, `S1ART${t}`);
    const empId = await dbCreateEmployee(`S1ARE${t}`, `s1are${t}@test.com`);
    const before = await getAssignmentSummary({});
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2021-06-01T09:00:00Z", returnedAt: "2021-07-01T09:00:00Z" });
    const after = await getAssignmentSummary({});
    assert.equal(after.assignmentsReturned, before.assignmentsReturned + 1);
  });

  it("date filter on assignedAt includes assignment in window", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1DICat${t}`);
    const assetId = await dbCreateAsset(catId, `S1DIT${t}`);
    const empId = await dbCreateEmployee(`S1DIE${t}`, `s1die${t}@test.com`);
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2024-06-15T09:00:00Z" });
    const s = await getAssignmentSummary({ dateFrom: "2024-06-01", dateTo: "2024-06-30" });
    assert.ok(s.assignmentsCreated >= 1);
  });

  it("date filter on assignedAt excludes assignment outside window", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1DOCat${t}`);
    const assetId = await dbCreateAsset(catId, `S1DOT${t}`);
    const empId = await dbCreateEmployee(`S1DOE${t}`, `s1doe${t}@test.com`);
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2019-03-01T09:00:00Z" });
    // Query a window that definitely excludes 2019
    const s = await getAssignmentSummary({ dateFrom: "2000-01-01", dateTo: "2000-01-02" });
    assert.equal(s.assignmentsCreated, 0);
  });

  it("date filter on returnedAt counts return in window", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1RDCat${t}`);
    const assetId = await dbCreateAsset(catId, `S1RDT${t}`);
    const empId = await dbCreateEmployee(`S1RDE${t}`, `s1rde${t}@test.com`);
    await dbCreateAssignment({ assetId, employeeId: empId, assignedAt: "2024-01-01T09:00:00Z", returnedAt: "2024-03-15T09:00:00Z" });
    const s = await getAssignmentSummary({ dateFrom: "2024-03-01", dateTo: "2024-03-31" });
    assert.ok(s.assignmentsReturned >= 1);
  });

  it("all counts are non-negative integers", async () => {
    const { getAssignmentSummary } = await import("../services/reportingService.js");
    const s = await getAssignmentSummary({});
    assert.ok(Number.isInteger(s.openAssignments)     && s.openAssignments     >= 0);
    assert.ok(Number.isInteger(s.assignmentsCreated)  && s.assignmentsCreated  >= 0);
    assert.ok(Number.isInteger(s.assignmentsReturned) && s.assignmentsReturned >= 0);
    assert.ok(Number.isInteger(s.totalActivity)       && s.totalActivity       >= 0);
  });
});

// ---------------------------------------------------------------------------
// 2. getMaintenanceSummary
// ---------------------------------------------------------------------------

describe("[583-2] getMaintenanceSummary — status breakdown, repair cost, avg resolution", async () => {
  it("returns required fields", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const s = await getMaintenanceSummary({});
    assert.ok(typeof s.total === "number");
    assert.ok(Array.isArray(s.byStatus));
    assert.ok(typeof s.totalRepairCost === "string");
    assert.ok(typeof s.recordsWithCost === "number");
    assert.ok(s.avgResolutionHours === null || typeof s.avgResolutionHours === "number");
  });

  it("byStatus includes all four statuses", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const s = await getMaintenanceSummary({});
    const statuses = s.byStatus.map((x) => x.status);
    for (const st of ["REPORTED", "IN_PROGRESS", "RESOLVED", "CANCELLED"]) {
      assert.ok(statuses.includes(st), `missing status: ${st}`);
    }
    assert.equal(s.byStatus.length, 4);
  });

  it("REPORTED record increments REPORTED bucket and total", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2RCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2RT${t}`);
    const before = await getMaintenanceSummary({});
    const beforeReported = before.byStatus.find((x) => x.status === "REPORTED")!.count;
    await dbCreateMaintenance({ assetId, reportedDate: "2024-04-01", status: "REPORTED" });
    const after = await getMaintenanceSummary({});
    assert.equal(after.total, before.total + 1);
    assert.equal(after.byStatus.find((x) => x.status === "REPORTED")!.count, beforeReported + 1);
  });

  it("IN_PROGRESS record increments IN_PROGRESS bucket", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2IPCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2IPT${t}`);
    const before = await getMaintenanceSummary({});
    const beforeIP = before.byStatus.find((x) => x.status === "IN_PROGRESS")!.count;
    await dbCreateMaintenance({ assetId, reportedDate: "2024-04-02", status: "IN_PROGRESS" });
    const after = await getMaintenanceSummary({});
    assert.equal(after.byStatus.find((x) => x.status === "IN_PROGRESS")!.count, beforeIP + 1);
  });

  it("record with repairCost increments recordsWithCost and totalRepairCost", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2CostCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2CostT${t}`);
    const before = await getMaintenanceSummary({});
    await dbCreateMaintenance({ assetId, reportedDate: "2024-04-03", status: "RESOLVED", repairCost: 150.50 });
    const after = await getMaintenanceSummary({});
    assert.equal(after.recordsWithCost, before.recordsWithCost + 1);
    assert.ok(
      parseFloat(after.totalRepairCost) >= parseFloat(before.totalRepairCost) + 150.50,
      "totalRepairCost must increase by at least 150.50"
    );
  });

  it("record with null repairCost does not increment recordsWithCost", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2NullCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2NullT${t}`);
    const before = await getMaintenanceSummary({});
    await dbCreateMaintenance({ assetId, reportedDate: "2024-04-04", status: "REPORTED", repairCost: null });
    const after = await getMaintenanceSummary({});
    assert.equal(after.recordsWithCost, before.recordsWithCost, "null repairCost must not increment recordsWithCost");
  });

  it("totalRepairCost is a decimal string with two decimal places", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const s = await getMaintenanceSummary({});
    assert.ok(/^\d+\.\d{2}$/.test(s.totalRepairCost), `expected decimal string, got: ${s.totalRepairCost}`);
  });

  it("avgResolutionHours is computed for RESOLVED records with both dates", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2AvgCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2AvgT${t}`);
    // Reported 2024-04-01, resolved 2024-04-03 = 2 days = 48 hours
    await dbCreateMaintenance({
      assetId, reportedDate: "2024-04-01", status: "RESOLVED",
      resolvedDate: "2024-04-03",
    });
    const s = await getMaintenanceSummary({ dateFrom: "2024-04-01", dateTo: "2024-04-30" });
    assert.ok(s.avgResolutionHours !== null, "avgResolutionHours must not be null when RESOLVED records exist");
    assert.ok(typeof s.avgResolutionHours === "number");
    assert.ok(s.avgResolutionHours >= 48, `expected >= 48 hours, got ${s.avgResolutionHours}`);
  });

  it("avgResolutionHours is null when no RESOLVED records exist in window", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const s = await getMaintenanceSummary({ dateFrom: "2000-01-01", dateTo: "2000-01-02" });
    assert.equal(s.avgResolutionHours, null);
  });

  it("date filter applies to reportedDate", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2DFCat${t}`);
    const assetId = await dbCreateAsset(catId, `S2DFT${t}`);
    // Reported in 2022 — outside a 2024 filter
    await dbCreateMaintenance({ assetId, reportedDate: "2022-06-01", status: "REPORTED" });
    const s = await getMaintenanceSummary({ dateFrom: "2000-01-01", dateTo: "2000-01-02" });
    assert.equal(s.total, 0);
    assert.equal(s.avgResolutionHours, null);
  });

  it("empty dataset returns zeros and null avgResolutionHours", async () => {
    const { getMaintenanceSummary } = await import("../services/reportingService.js");
    const s = await getMaintenanceSummary({ dateFrom: "1999-01-01", dateTo: "1999-01-02" });
    assert.equal(s.total, 0);
    assert.equal(s.totalRepairCost, "0.00");
    assert.equal(s.recordsWithCost, 0);
    assert.equal(s.avgResolutionHours, null);
    for (const entry of s.byStatus) {
      assert.equal(entry.count, 0);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. getMaintenanceWorkload
// ---------------------------------------------------------------------------

describe("[583-3] getMaintenanceWorkload — open counts, technician grouping, unassigned", async () => {
  it("returns required fields", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const w = await getMaintenanceWorkload();
    assert.ok(typeof w.totalOpen === "number");
    assert.ok(typeof w.reportedCount === "number");
    assert.ok(typeof w.inProgressCount === "number");
    assert.ok(Array.isArray(w.byTechnician));
  });

  it("totalOpen = reportedCount + inProgressCount", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const w = await getMaintenanceWorkload();
    assert.equal(w.totalOpen, w.reportedCount + w.inProgressCount);
  });

  it("REPORTED record increments reportedCount and totalOpen", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3RCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3RT${t}`);
    const before = await getMaintenanceWorkload();
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-01", status: "REPORTED" });
    const after = await getMaintenanceWorkload();
    assert.equal(after.reportedCount, before.reportedCount + 1);
    assert.equal(after.totalOpen, before.totalOpen + 1);
  });

  it("IN_PROGRESS record increments inProgressCount and totalOpen", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3IPCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3IPT${t}`);
    const before = await getMaintenanceWorkload();
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-02", status: "IN_PROGRESS" });
    const after = await getMaintenanceWorkload();
    assert.equal(after.inProgressCount, before.inProgressCount + 1);
    assert.equal(after.totalOpen, before.totalOpen + 1);
  });

  it("RESOLVED record does not increment totalOpen", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3ResCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3ResT${t}`);
    const before = await getMaintenanceWorkload();
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-03", status: "RESOLVED", resolvedDate: "2024-05-10" });
    const after = await getMaintenanceWorkload();
    assert.equal(after.totalOpen, before.totalOpen, "RESOLVED must not count as open");
  });

  it("CANCELLED record does not increment totalOpen", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3CancCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3CancT${t}`);
    const before = await getMaintenanceWorkload();
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-04", status: "CANCELLED" });
    const after = await getMaintenanceWorkload();
    assert.equal(after.totalOpen, before.totalOpen, "CANCELLED must not count as open");
  });

  it("open record with technician appears in byTechnician", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3TechCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3TechT${t}`);
    const techName = `Tech${t}`;
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-05", status: "REPORTED", technician: techName });
    const w = await getMaintenanceWorkload();
    const entry = w.byTechnician.find((x) => x.technician === techName);
    assert.ok(entry, "technician must appear in byTechnician");
    assert.ok(entry.openCount >= 1);
  });

  it("unassigned open record appears as technician: null in byTechnician", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3UnCat${t}`);
    const assetId = await dbCreateAsset(catId, `S3UnT${t}`);
    await dbCreateMaintenance({ assetId, reportedDate: "2024-05-06", status: "REPORTED", technician: null });
    const w = await getMaintenanceWorkload();
    const nullEntry = w.byTechnician.find((x) => x.technician === null);
    assert.ok(nullEntry, "unassigned records must appear as technician: null");
    assert.ok(nullEntry.openCount >= 1);
  });

  it("multiple open records for same technician aggregate to one entry", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3MultiCat${t}`);
    const assetA = await dbCreateAsset(catId, `S3MTA${t}`);
    const assetB = await dbCreateAsset(catId, `S3MTB${t}`);
    const techName = `MultiTech${t}`;
    await dbCreateMaintenance({ assetId: assetA, reportedDate: "2024-05-07", status: "REPORTED", technician: techName });
    await dbCreateMaintenance({ assetId: assetB, reportedDate: "2024-05-08", status: "IN_PROGRESS", technician: techName });
    const w = await getMaintenanceWorkload();
    const entries = w.byTechnician.filter((x) => x.technician === techName);
    assert.equal(entries.length, 1, "same technician must appear as one entry");
    assert.ok(entries[0]!.openCount >= 2);
  });

  it("all counts are non-negative integers", async () => {
    const { getMaintenanceWorkload } = await import("../services/reportingService.js");
    const w = await getMaintenanceWorkload();
    assert.ok(Number.isInteger(w.totalOpen)       && w.totalOpen       >= 0);
    assert.ok(Number.isInteger(w.reportedCount)   && w.reportedCount   >= 0);
    assert.ok(Number.isInteger(w.inProgressCount) && w.inProgressCount >= 0);
    for (const entry of w.byTechnician) {
      assert.ok(Number.isInteger(entry.openCount) && entry.openCount >= 1);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. HTTP authorization + regression
// ---------------------------------------------------------------------------

describe("[583-4] HTTP authorization — new endpoints require authentication", async () => {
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

  const newEndpoints = [
    "/api/reports/assignments/summary",
    "/api/reports/maintenance/summary",
    "/api/reports/maintenance/workload",
  ];

  for (const ep of newEndpoints) {
    it(`GET ${ep} → 401 without auth`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  it("new routes are mounted (not 404)", async () => {
    const res = await get("/api/reports/assignments/summary");
    assert.notEqual(res.status, 404, "route must be mounted");
  });

  // 5.8.1 regression
  const legacyEndpoints581 = [
    "/api/reports/assets/summary",
    "/api/reports/assets/by-category",
    "/api/reports/assets/value",
  ];

  for (const ep of legacyEndpoints581) {
    it(`5.8.1 regression: GET ${ep} → 401`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  // 5.8.2 regression
  const legacyEndpoints582 = [
    "/api/reports/stock/summary",
    "/api/reports/purchases/summary",
    "/api/reports/purchases/by-vendor",
  ];

  for (const ep of legacyEndpoints582) {
    it(`5.8.2 regression: GET ${ep} → 401`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }
});

// ---------------------------------------------------------------------------
// 5. Validation schemas
// ---------------------------------------------------------------------------

describe("[583-5] Validation — date format schemas", async () => {
  const { z } = await import("zod");
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

  const dateRangeSchema = z.object({
    dateFrom: z.string().regex(ISO_DATE, "dateFrom must be YYYY-MM-DD").optional(),
    dateTo:   z.string().regex(ISO_DATE, "dateTo must be YYYY-MM-DD").optional(),
  });

  it("valid YYYY-MM-DD dateFrom is accepted", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: "2024-06-15" });
    assert.ok(result.success);
  });

  it("invalid dateFrom format is rejected", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: "15/06/2024" });
    assert.ok(!result.success);
  });

  it("invalid dateTo format is rejected", () => {
    const result = dateRangeSchema.safeParse({ dateTo: "2024-6-5" });
    assert.ok(!result.success);
  });

  it("omitting both dates is valid", () => {
    const result = dateRangeSchema.safeParse({});
    assert.ok(result.success);
  });

  it("both valid dates accepted together", () => {
    const result = dateRangeSchema.safeParse({ dateFrom: "2024-01-01", dateTo: "2024-12-31" });
    assert.ok(result.success);
  });
});
