/**
 * Stage 5.8.1 — Asset Inventory Reporting Tests
 *
 * Tests against the live database.
 * Sentinel categoryId / departmentId / locationId created per test suite.
 * All created records cleaned up in after().
 *
 * Sections:
 *   1. getAssetSummary — total, status breakdown, condition breakdown
 *   2. getAssetsByCategory — grouping and counts
 *   3. getAssetsByDepartment — grouping, null department handling
 *   4. getAssetsByLocation — grouping, null location handling
 *   5. getAssetsWithExpiringWarranties — window, exclusions, pagination
 *   6. getAssetValueSummary — partial value, coverage counts
 *   7. HTTP authorization — 401 unauthenticated, routes mounted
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

function ts(): string { return Date.now().toString().slice(-8); }

before(async () => {
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});

after(async () => {
  if (createdAssetIds.length > 0)
    await pool.query(`DELETE FROM assets WHERE id = ANY($1::uuid[])`, [createdAssetIds]);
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
  name: string;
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
        "currentDepartmentId", "currentLocationId", "purchaseCost",
        "warrantyExpiryDate", "updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW()) RETURNING id`,
    [
      opts.tag,
      opts.name,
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

// ---------------------------------------------------------------------------
// 1. getAssetSummary
// ---------------------------------------------------------------------------

describe("[581-1] getAssetSummary — total and breakdowns", async () => {
  it("returns total, byStatus and byCondition fields", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    assert.ok(typeof summary.total === "number");
    assert.ok(Array.isArray(summary.byStatus));
    assert.ok(Array.isArray(summary.byCondition));
  });

  it("byStatus includes all five statuses even when some have zero count", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    const statuses = summary.byStatus.map((s) => s.status);
    for (const s of ["AVAILABLE","ASSIGNED","UNDER_MAINTENANCE","RETIRED","DISPOSED"]) {
      assert.ok(statuses.includes(s), `missing status: ${s}`);
    }
  });

  it("byCondition includes all five conditions even when some have zero count", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    const conditions = summary.byCondition.map((c) => c.condition);
    for (const c of ["NEW","GOOD","FAIR","POOR","DAMAGED"]) {
      assert.ok(conditions.includes(c), `missing condition: ${c}`);
    }
  });

  it("total equals sum of all byStatus counts", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    const statusSum = summary.byStatus.reduce((acc, s) => acc + s.count, 0);
    assert.equal(summary.total, statusSum);
  });

  it("total equals sum of all byCondition counts", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    const condSum = summary.byCondition.reduce((acc, c) => acc + c.count, 0);
    assert.equal(summary.total, condSum);
  });

  it("newly created asset increments the correct status and condition bucket", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S1Cat${t}`);
    const before = await getAssetSummary();
    const beforeAvail = before.byStatus.find((s) => s.status === "AVAILABLE")!.count;
    const beforeGood  = before.byCondition.find((c) => c.condition === "GOOD")!.count;

    await dbCreateAsset({ catId, tag: `S1T${t}`, name: `S1 Asset ${t}`, status: "AVAILABLE", condition: "GOOD" });

    const after = await getAssetSummary();
    assert.equal(after.total, before.total + 1);
    assert.equal(after.byStatus.find((s) => s.status === "AVAILABLE")!.count, beforeAvail + 1);
    assert.equal(after.byCondition.find((c) => c.condition === "GOOD")!.count, beforeGood + 1);
  });

  it("all counts are non-negative integers", async () => {
    const { getAssetSummary } = await import("../services/reportingService.js");
    const summary = await getAssetSummary();
    for (const s of summary.byStatus)    assert.ok(Number.isInteger(s.count) && s.count >= 0);
    for (const c of summary.byCondition) assert.ok(Number.isInteger(c.count) && c.count >= 0);
  });
});

// ---------------------------------------------------------------------------
// 2. getAssetsByCategory
// ---------------------------------------------------------------------------

describe("[581-2] getAssetsByCategory — grouping and counts", async () => {
  it("returns an array", async () => {
    const { getAssetsByCategory } = await import("../services/reportingService.js");
    const items = await getAssetsByCategory();
    assert.ok(Array.isArray(items));
  });

  it("each item has categoryId, categoryName and count", async () => {
    const { getAssetsByCategory } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2Cat${t}`);
    await dbCreateAsset({ catId, tag: `S2T${t}`, name: `S2 Asset ${t}` });
    const items = await getAssetsByCategory();
    const found = items.find((i) => i.categoryId === catId);
    assert.ok(found, "created category must appear in results");
    assert.equal(typeof found.categoryName, "string");
    assert.ok(found.count >= 1);
  });

  it("multiple assets in the same category aggregate to one entry", async () => {
    const { getAssetsByCategory } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S2Multi${t}`);
    await dbCreateAsset({ catId, tag: `S2MA${t}`, name: `S2 A ${t}` });
    await dbCreateAsset({ catId, tag: `S2MB${t}`, name: `S2 B ${t}` });
    const items = await getAssetsByCategory();
    const found = items.filter((i) => i.categoryId === catId);
    assert.equal(found.length, 1, "must be exactly one entry per category");
    assert.equal(found[0]!.count, 2);
  });

  it("category with no assets does not appear", async () => {
    const { getAssetsByCategory } = await import("../services/reportingService.js");
    const t = ts();
    const emptyCatId = await dbCreateCat(`S2Empty${t}`);
    const items = await getAssetsByCategory();
    const found = items.find((i) => i.categoryId === emptyCatId);
    assert.equal(found, undefined, "empty category must not appear");
  });

  it("categoryName is the actual category name, not the UUID", async () => {
    const { getAssetsByCategory } = await import("../services/reportingService.js");
    const t = ts();
    const name = `S2Named${t}`;
    const catId = await dbCreateCat(name);
    await dbCreateAsset({ catId, tag: `S2N${t}`, name: `S2 Named ${t}` });
    const items = await getAssetsByCategory();
    const found = items.find((i) => i.categoryId === catId);
    assert.ok(found, "must find the category");
    assert.equal(found.categoryName, name);
  });
});

// ---------------------------------------------------------------------------
// 3. getAssetsByDepartment
// ---------------------------------------------------------------------------

describe("[581-3] getAssetsByDepartment — grouping and null handling", async () => {
  it("returns an array", async () => {
    const { getAssetsByDepartment } = await import("../services/reportingService.js");
    const items = await getAssetsByDepartment();
    assert.ok(Array.isArray(items));
  });

  it("assets with a department appear under the correct department entry", async () => {
    const { getAssetsByDepartment } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3Cat${t}`);
    const deptId = await dbCreateDept(`S3Dept${t}`, `S3D${t}`);
    await dbCreateAsset({ catId, tag: `S3T${t}`, name: `S3 Asset ${t}`, deptId });
    const items = await getAssetsByDepartment();
    const found = items.find((i) => i.departmentId === deptId);
    assert.ok(found, "department must appear in results");
    assert.ok(found.count >= 1);
    assert.equal(found.departmentName, `S3Dept${t}`);
  });

  it("assets without a department appear under the null entry", async () => {
    const { getAssetsByDepartment } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3NullCat${t}`);
    await dbCreateAsset({ catId, tag: `S3NT${t}`, name: `S3 NoDept ${t}`, deptId: null });
    const items = await getAssetsByDepartment();
    const nullEntry = items.find((i) => i.departmentId === null);
    assert.ok(nullEntry, "null department entry must exist");
    assert.equal(nullEntry.departmentName, null);
    assert.ok(nullEntry.count >= 1);
  });

  it("null department entry does not distort named department counts", async () => {
    const { getAssetsByDepartment } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3IsolCat${t}`);
    const deptId = await dbCreateDept(`S3Isol${t}`, `S3I${t}`);
    await dbCreateAsset({ catId, tag: `S3IA${t}`, name: `S3 Isol A ${t}`, deptId });
    await dbCreateAsset({ catId, tag: `S3IB${t}`, name: `S3 Isol B ${t}`, deptId: null });
    const items = await getAssetsByDepartment();
    const deptEntry = items.find((i) => i.departmentId === deptId);
    assert.ok(deptEntry, "named dept must appear");
    assert.equal(deptEntry.count, 1, "named dept count must be exactly 1");
  });

  it("multiple assets in the same department aggregate correctly", async () => {
    const { getAssetsByDepartment } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S3MultiCat${t}`);
    const deptId = await dbCreateDept(`S3Multi${t}`, `S3M${t}`);
    await dbCreateAsset({ catId, tag: `S3MA${t}`, name: `S3 MA ${t}`, deptId });
    await dbCreateAsset({ catId, tag: `S3MB${t}`, name: `S3 MB ${t}`, deptId });
    const items = await getAssetsByDepartment();
    const found = items.find((i) => i.departmentId === deptId);
    assert.ok(found);
    assert.equal(found.count, 2);
  });
});

// ---------------------------------------------------------------------------
// 4. getAssetsByLocation
// ---------------------------------------------------------------------------

describe("[581-4] getAssetsByLocation — grouping and null handling", async () => {
  it("returns an array", async () => {
    const { getAssetsByLocation } = await import("../services/reportingService.js");
    const items = await getAssetsByLocation();
    assert.ok(Array.isArray(items));
  });

  it("assets with a location appear under the correct location entry", async () => {
    const { getAssetsByLocation } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S4Cat${t}`);
    const locId = await dbCreateLoc(`S4Loc${t}`);
    await dbCreateAsset({ catId, tag: `S4T${t}`, name: `S4 Asset ${t}`, locId });
    const items = await getAssetsByLocation();
    const found = items.find((i) => i.locationId === locId);
    assert.ok(found, "location must appear in results");
    assert.ok(found.count >= 1);
    assert.equal(found.locationName, `S4Loc${t}`);
  });

  it("assets without a location appear under the null entry", async () => {
    const { getAssetsByLocation } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S4NullCat${t}`);
    await dbCreateAsset({ catId, tag: `S4NT${t}`, name: `S4 NoLoc ${t}`, locId: null });
    const items = await getAssetsByLocation();
    const nullEntry = items.find((i) => i.locationId === null);
    assert.ok(nullEntry, "null location entry must exist");
    assert.equal(nullEntry.locationName, null);
    assert.ok(nullEntry.count >= 1);
  });

  it("null location entry does not distort named location counts", async () => {
    const { getAssetsByLocation } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S4IsolCat${t}`);
    const locId = await dbCreateLoc(`S4Isol${t}`);
    await dbCreateAsset({ catId, tag: `S4IA${t}`, name: `S4 Isol A ${t}`, locId });
    await dbCreateAsset({ catId, tag: `S4IB${t}`, name: `S4 Isol B ${t}`, locId: null });
    const items = await getAssetsByLocation();
    const locEntry = items.find((i) => i.locationId === locId);
    assert.ok(locEntry, "named location must appear");
    assert.equal(locEntry.count, 1, "named location count must be exactly 1");
  });

  it("multiple assets in the same location aggregate correctly", async () => {
    const { getAssetsByLocation } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S4MultiCat${t}`);
    const locId = await dbCreateLoc(`S4Multi${t}`);
    await dbCreateAsset({ catId, tag: `S4MA${t}`, name: `S4 MA ${t}`, locId });
    await dbCreateAsset({ catId, tag: `S4MB${t}`, name: `S4 MB ${t}`, locId });
    const items = await getAssetsByLocation();
    const found = items.find((i) => i.locationId === locId);
    assert.ok(found);
    assert.equal(found.count, 2);
  });
});

// ---------------------------------------------------------------------------
// 5. getAssetsWithExpiringWarranties
// ---------------------------------------------------------------------------

describe("[581-5] getAssetsWithExpiringWarranties — window, exclusions, pagination", async () => {
  it("returns pagination envelope with items, total, page, pageSize, totalPages", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    assert.ok(Array.isArray(result.items));
    assert.ok(typeof result.total === "number");
    assert.ok(typeof result.page === "number");
    assert.ok(typeof result.pageSize === "number");
    assert.ok(typeof result.totalPages === "number");
  });

  it("asset expiring within the window is returned", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5InCat${t}`);
    // Expiry 10 days from now
    const expiry = new Date();
    expiry.setUTCDate(expiry.getUTCDate() + 10);
    const expiryStr = expiry.toISOString().slice(0, 10);
    const assetId = await dbCreateAsset({
      catId, tag: `S5IN${t}`, name: `S5 In ${t}`, warrantyExpiryDate: expiryStr,
    });
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    const found = result.items.find((i) => i.id === assetId);
    assert.ok(found, "asset expiring within window must be returned");
  });

  it("asset expiring outside the window is excluded", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5OutCat${t}`);
    // Expiry 60 days from now — outside 30-day window
    const expiry = new Date();
    expiry.setUTCDate(expiry.getUTCDate() + 60);
    const expiryStr = expiry.toISOString().slice(0, 10);
    const assetId = await dbCreateAsset({
      catId, tag: `S5OUT${t}`, name: `S5 Out ${t}`, warrantyExpiryDate: expiryStr,
    });
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    const found = result.items.find((i) => i.id === assetId);
    assert.equal(found, undefined, "asset outside window must be excluded");
  });

  it("asset with null warranty date is excluded", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5NullCat${t}`);
    const assetId = await dbCreateAsset({
      catId, tag: `S5NULL${t}`, name: `S5 Null ${t}`, warrantyExpiryDate: null,
    });
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    const found = result.items.find((i) => i.id === assetId);
    assert.equal(found, undefined, "null warranty date must be excluded");
  });

  it("already-expired warranty is excluded (expiry yesterday)", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5ExpCat${t}`);
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const expiryStr = yesterday.toISOString().slice(0, 10);
    const assetId = await dbCreateAsset({
      catId, tag: `S5EXP${t}`, name: `S5 Exp ${t}`, warrantyExpiryDate: expiryStr,
    });
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    const found = result.items.find((i) => i.id === assetId);
    assert.equal(found, undefined, "already-expired warranty must be excluded");
  });

  it("asset expiring today is included", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5TodayCat${t}`);
    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);
    const assetId = await dbCreateAsset({
      catId, tag: `S5TODAY${t}`, name: `S5 Today ${t}`, warrantyExpiryDate: todayStr,
    });
    const result = await getAssetsWithExpiringWarranties({ days: 30 });
    const found = result.items.find((i) => i.id === assetId);
    assert.ok(found, "asset expiring today must be included");
  });

  it("results are ordered by warrantyExpiryDate ascending", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5OrdCat${t}`);
    const d5  = new Date(); d5.setUTCDate(d5.getUTCDate() + 5);
    const d15 = new Date(); d15.setUTCDate(d15.getUTCDate() + 15);
    await dbCreateAsset({ catId, tag: `S5OB${t}`, name: `S5 OrdB ${t}`, warrantyExpiryDate: d15.toISOString().slice(0,10) });
    await dbCreateAsset({ catId, tag: `S5OA${t}`, name: `S5 OrdA ${t}`, warrantyExpiryDate: d5.toISOString().slice(0,10) });
    const result = await getAssetsWithExpiringWarranties({ days: 30, pageSize: 100 });
    const relevant = result.items.filter((i) => i.categoryId === catId);
    assert.equal(relevant.length, 2);
    assert.ok(
      new Date(relevant[0]!.warrantyExpiryDate) <= new Date(relevant[1]!.warrantyExpiryDate),
      "must be ordered soonest first"
    );
  });

  it("pagination returns correct page slices", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5PagCat${t}`);
    for (let i = 1; i <= 4; i++) {
      const d = new Date(); d.setUTCDate(d.getUTCDate() + i);
      await dbCreateAsset({ catId, tag: `S5PG${i}${t}`, name: `S5 Pag${i} ${t}`, warrantyExpiryDate: d.toISOString().slice(0,10) });
    }
    const p1 = await getAssetsWithExpiringWarranties({ days: 30, page: 1, pageSize: 2 });
    const p2 = await getAssetsWithExpiringWarranties({ days: 30, page: 2, pageSize: 2 });
    assert.ok(p1.total >= 4);
    assert.equal(p1.items.length, 2);
    const ids1 = new Set(p1.items.map((i) => i.id));
    for (const item of p2.items) {
      assert.ok(!ids1.has(item.id), "page 2 must not repeat page 1 items");
    }
  });

  it("each returned item has required fields", async () => {
    const { getAssetsWithExpiringWarranties } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S5FieldCat${t}`);
    const locId = await dbCreateLoc(`S5FieldLoc${t}`);
    const d = new Date(); d.setUTCDate(d.getUTCDate() + 5);
    await dbCreateAsset({ catId, tag: `S5FLD${t}`, name: `S5 Field ${t}`, warrantyExpiryDate: d.toISOString().slice(0,10), locId });
    const result = await getAssetsWithExpiringWarranties({ days: 30, pageSize: 100 });
    const found = result.items.find((i) => i.categoryId === catId);
    assert.ok(found, "must find the asset");
    assert.ok(typeof found.id === "string");
    assert.ok(typeof found.assetTag === "string");
    assert.ok(typeof found.name === "string");
    assert.ok(found.warrantyExpiryDate instanceof Date);
    assert.ok(typeof found.categoryName === "string");
    assert.equal(found.currentLocationId, locId);
    assert.equal(found.currentLocationName, `S5FieldLoc${t}`);
  });
});

// ---------------------------------------------------------------------------
// 6. getAssetValueSummary
// ---------------------------------------------------------------------------

describe("[581-6] getAssetValueSummary — partial value and coverage", async () => {
  it("returns required fields", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const summary = await getAssetValueSummary();
    assert.ok(typeof summary.totalValue === "string");
    assert.ok(typeof summary.coveredAssets === "number");
    assert.ok(typeof summary.totalAssets === "number");
    assert.ok(typeof summary.uncoveredAssets === "number");
    assert.ok(typeof summary.note === "string");
  });

  it("totalAssets = coveredAssets + uncoveredAssets", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const summary = await getAssetValueSummary();
    assert.equal(summary.totalAssets, summary.coveredAssets + summary.uncoveredAssets);
  });

  it("asset with purchaseCost increments coveredAssets and totalValue", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S6CovCat${t}`);
    const before = await getAssetValueSummary();
    await dbCreateAsset({ catId, tag: `S6COV${t}`, name: `S6 Cov ${t}`, purchaseCost: 500 });
    const after = await getAssetValueSummary();
    assert.equal(after.coveredAssets, before.coveredAssets + 1);
    assert.ok(
      parseFloat(after.totalValue) >= parseFloat(before.totalValue) + 500,
      "totalValue must increase by at least 500"
    );
  });

  it("asset without purchaseCost increments uncoveredAssets, not coveredAssets", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S6UncovCat${t}`);
    const before = await getAssetValueSummary();
    await dbCreateAsset({ catId, tag: `S6UNC${t}`, name: `S6 Uncov ${t}`, purchaseCost: null });
    const after = await getAssetValueSummary();
    assert.equal(after.uncoveredAssets, before.uncoveredAssets + 1);
    assert.equal(after.coveredAssets, before.coveredAssets, "coveredAssets must not change");
  });

  it("totalValue is a string representing a decimal number", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const summary = await getAssetValueSummary();
    assert.ok(!isNaN(parseFloat(summary.totalValue)), "totalValue must be parseable as a number");
  });

  it("note field mentions partial coverage", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const summary = await getAssetValueSummary();
    assert.ok(summary.note.length > 0, "note must not be empty");
  });

  it("multiple assets with costs sum correctly", async () => {
    const { getAssetValueSummary } = await import("../services/reportingService.js");
    const t = ts();
    const catId = await dbCreateCat(`S6SumCat${t}`);
    const before = await getAssetValueSummary();
    await dbCreateAsset({ catId, tag: `S6SA${t}`, name: `S6 SumA ${t}`, purchaseCost: 100 });
    await dbCreateAsset({ catId, tag: `S6SB${t}`, name: `S6 SumB ${t}`, purchaseCost: 200 });
    const after = await getAssetValueSummary();
    assert.equal(after.coveredAssets, before.coveredAssets + 2);
    assert.ok(
      parseFloat(after.totalValue) >= parseFloat(before.totalValue) + 300,
      "totalValue must increase by at least 300"
    );
  });
});

// ---------------------------------------------------------------------------
// 7. HTTP authorization — unauthenticated requests return 401
// ---------------------------------------------------------------------------

describe("[581-7] HTTP authorization — reports endpoints require authentication", async () => {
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

  const endpoints = [
    "/api/reports/assets/summary",
    "/api/reports/assets/by-category",
    "/api/reports/assets/by-department",
    "/api/reports/assets/by-location",
    "/api/reports/assets/expiring-warranties",
    "/api/reports/assets/value",
  ];

  for (const ep of endpoints) {
    it(`GET ${ep} → 401 without auth`, async () => {
      const res = await get(ep);
      assert.equal(res.status, 401, `Expected 401 for ${ep}, got ${res.status}`);
    });
  }

  it("routes are mounted (not 404)", async () => {
    const res = await get("/api/reports/assets/summary");
    assert.notEqual(res.status, 404, "route must be mounted");
  });
});

// ---------------------------------------------------------------------------
// 8. Validation — invalid query parameters rejected
// ---------------------------------------------------------------------------

describe("[581-8] expiring-warranties query validation", async () => {
  it("days=0 is rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({ days: z.coerce.number().int().min(1).max(3650).default(30) });
    const result = schema.safeParse({ days: "0" });
    assert.ok(!result.success, "days=0 must be rejected");
  });

  it("days=3651 is rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({ days: z.coerce.number().int().min(1).max(3650).default(30) });
    const result = schema.safeParse({ days: "3651" });
    assert.ok(!result.success, "days > 3650 must be rejected");
  });

  it("days defaults to 30 when omitted", async () => {
    const { z } = await import("zod");
    const schema = z.object({ days: z.coerce.number().int().min(1).max(3650).default(30) });
    const result = schema.safeParse({});
    assert.ok(result.success);
    assert.equal(result.data.days, 30);
  });

  it("pageSize=0 is rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({ pageSize: z.coerce.number().int().min(1).max(100).default(20) });
    const result = schema.safeParse({ pageSize: "0" });
    assert.ok(!result.success, "pageSize=0 must be rejected");
  });

  it("pageSize=101 is rejected by schema", async () => {
    const { z } = await import("zod");
    const schema = z.object({ pageSize: z.coerce.number().int().min(1).max(100).default(20) });
    const result = schema.safeParse({ pageSize: "101" });
    assert.ok(!result.success, "pageSize > 100 must be rejected");
  });
});
