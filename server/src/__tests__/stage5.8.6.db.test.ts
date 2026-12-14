/**
 * Stage 5.8.6 — Reporting Exports Tests
 *
 * Covers:
 *   1. csvWriter unit tests (formula-injection, quoting, typed cells)
 *   2. exportConcurrency slot logic
 *   3. Preflight count parity with iterator for each report type
 *   4. Cursor pagination determinism (no skips, no duplicates, no inner cap)
 *   5. Controller-level authorized flow: CSV content, Content-Type / filename,
 *      formula-injection safety end-to-end, decimal precision, null handling,
 *      and date / status filtering.
 *   6. Controller-level XLSX flow: ZIP signature, worksheet XML, filename.
 *   7. Size-cap preflight: 400 EXPORT_LIMIT_EXCEEDED, no body emitted.
 *   8. XLSX concurrency limit: 503 with Retry-After when at capacity.
 *   9. Invalid parameter rejection.
 *  10. HTTP authorization: 401 without auth on the export route.
 *  11. Regression: 5.8.1–5.8.5 endpoints still return 401 without auth.
 *
 * Authorized flows are exercised by invoking the handler directly with a
 * mock Response — the middleware chain is covered by the 401 tests, and the
 * handler itself performs no auth decisions of its own.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { Pool } from "pg";

// ---------------------------------------------------------------------------
// MockResponse — records enough of the Express surface for the handler
// ---------------------------------------------------------------------------

class MockResponse extends EventEmitter {
  statusCode = 200;
  headers = new Map<string, string | number>();
  writes: string[] = [];
  ended = false;
  endData: Buffer | string | null = null;
  jsonBody: unknown = null;
  destroyed = false;
  destroyError: Error | null = null;

  get writableEnded(): boolean { return this.ended; }

  status(code: number): this { this.statusCode = code; return this; }
  setHeader(k: string, v: string | number): this { this.headers.set(k.toLowerCase(), v); return this; }
  getHeader(k: string): string | number | undefined { return this.headers.get(k.toLowerCase()); }
  write(chunk: string): boolean {
    if (!this.ended && !this.destroyed) this.writes.push(chunk);
    return true; // No backpressure in the mock.
  }
  end(data?: Buffer | string): this {
    if (data !== undefined) this.endData = data;
    if (!this.ended) {
      this.ended = true;
      this.emit("close");
    }
    return this;
  }
  json(body: unknown): this {
    this.jsonBody = body;
    this.end();
    return this;
  }
  destroy(err?: Error): this {
    this.destroyed = true;
    this.destroyError = err ?? null;
    if (!this.ended) this.end();
    return this;
  }
  // EventEmitter-only extras the handler uses:
  removeListener(evt: string, fn: (...args: unknown[]) => void): this {
    super.removeListener(evt, fn);
    return this;
  }
  off(evt: string, fn: (...args: unknown[]) => void): this {
    super.off(evt, fn);
    return this;
  }
}

function makeReq(params: { reportType: string }, query: Record<string, string> = {}) {
  return { params, query } as unknown as import("express").Request;
}

function csvBody(res: MockResponse): string {
  // header line (if any) then streamed rows.
  return res.writes.join("");
}

// ---------------------------------------------------------------------------
// DB setup
// ---------------------------------------------------------------------------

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

// DB helpers ----------------------------------------------------------------

async function dbCreateCat(name: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO asset_categories (name, "isSerialized", "updatedAt") VALUES ($1, false, NOW()) RETURNING id`,
    [name],
  );
  const id = r.rows[0]!.id; createdCatIds.push(id); return id;
}

async function dbCreateAsset(opts: {
  catId: string; tag: string; name?: string; status?: string; condition?: string;
  deptId?: string | null; locId?: string | null; purchaseCost?: number | null;
  warrantyExpiryDate?: string | null;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO assets
       ("assetTag", name, "categoryId", status, condition,
        "currentDepartmentId", "currentLocationId", "purchaseCost",
        "warrantyExpiryDate", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()) RETURNING id`,
    [
      opts.tag,
      opts.name ?? `Asset ${opts.tag}`,
      opts.catId,
      opts.status ?? "AVAILABLE",
      opts.condition ?? "NEW",
      opts.deptId ?? null, opts.locId ?? null,
      opts.purchaseCost ?? null, opts.warrantyExpiryDate ?? null,
    ],
  );
  const id = r.rows[0]!.id; createdAssetIds.push(id); return id;
}

async function dbCreateDept(name: string, code: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO departments (name, code, "updatedAt") VALUES ($1, $2, NOW()) RETURNING id`,
    [name, code],
  );
  const id = r.rows[0]!.id; createdDeptIds.push(id); return id;
}

async function dbCreateLoc(name: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO locations (name, "updatedAt") VALUES ($1, NOW()) RETURNING id`,
    [name],
  );
  const id = r.rows[0]!.id; createdLocIds.push(id); return id;
}

async function dbCreateVendor(name: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO vendors (name, "updatedAt") VALUES ($1, NOW()) RETURNING id`, [name],
  );
  const id = r.rows[0]!.id; createdVendorIds.push(id); return id;
}

async function dbCreateStockItem(opts: {
  name: string; sku: string; currentQuantity?: number; minimumQuantity?: number;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO stock_items (name, sku, "currentQuantity", "minimumQuantity", "updatedAt")
     VALUES ($1, $2, $3, $4, NOW()) RETURNING id`,
    [opts.name, opts.sku, opts.currentQuantity ?? 0, opts.minimumQuantity ?? 0],
  );
  const id = r.rows[0]!.id; createdStockItemIds.push(id); return id;
}

async function dbCreateMaintenance(opts: {
  assetId: string; reportedDate: string; status?: string;
  resolvedDate?: string | null; repairCost?: number | null;
  technician?: string | null; problem?: string;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO maintenance_records
       ("assetId", "problemDescription", status, "reportedDate",
        "resolvedDate", "repairCost", technician, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) RETURNING id`,
    [opts.assetId, opts.problem ?? "test problem",
     opts.status ?? "REPORTED", opts.reportedDate,
     opts.resolvedDate ?? null, opts.repairCost ?? null, opts.technician ?? null],
  );
  const id = r.rows[0]!.id; createdMaintenanceIds.push(id); return id;
}

async function dbCreateEmployee(num: string, email: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO employees ("employeeNumber", "firstName", "lastName", email, "updatedAt")
     VALUES ($1, 'Test', 'User', $2, NOW()) RETURNING id`,
    [num, email],
  );
  const id = r.rows[0]!.id; createdEmployeeIds.push(id); return id;
}

async function dbCreateAssignment(opts: {
  assetId: string; employeeId: string; assignedAt: string; returnedAt?: string | null;
  notes?: string | null;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO asset_assignments ("assetId", "employeeId", "assignedAt", "returnedAt", notes)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [opts.assetId, opts.employeeId, opts.assignedAt, opts.returnedAt ?? null, opts.notes ?? null],
  );
  const id = r.rows[0]!.id; createdAssignmentIds.push(id); return id;
}

async function dbCreatePurchase(opts: {
  vendorId: string; referenceNumber: string; purchaseDate: string;
  totalAmount: number; status?: string;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO purchases ("vendorId", "referenceNumber", "purchaseDate",
       "totalAmount", status, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING id`,
    [opts.vendorId, opts.referenceNumber, opts.purchaseDate, opts.totalAmount, opts.status ?? "DRAFT"],
  );
  const id = r.rows[0]!.id; createdPurchaseIds.push(id); return id;
}

async function dbCreatePurchaseItem(opts: {
  purchaseId: string; stockItemId: string; description: string;
  quantity: number; unitCost: number; totalCost: number; quantityReceived?: number;
}): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO purchase_items
       ("purchaseId", "stockItemId", description, quantity, "unitCost", "totalCost", "quantityReceived")
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [opts.purchaseId, opts.stockItemId, opts.description, opts.quantity,
     opts.unitCost, opts.totalCost, opts.quantityReceived ?? 0],
  );
  return r.rows[0]!.id;
}

// ===========================================================================
// 1. csvWriter unit tests
// ===========================================================================

describe("[586-1] csvWriter — formula-injection, quoting, typed cells", async () => {
  const mod = await import("../utils/csvWriter.js");

  it("null and undefined render as empty cells", () => {
    assert.equal(mod.escapeCsvText(null), "");
    assert.equal(mod.escapeCsvText(undefined), "");
    assert.equal(mod.csvNumeric(null), "");
    assert.equal(mod.csvDecimal(null), "");
    assert.equal(mod.csvDate(null), "");
    assert.equal(mod.csvDateTime(null), "");
  });

  it("escapeCsvText prepends apostrophe for leading '=' / '+' / '-' / '@'", () => {
    assert.equal(mod.escapeCsvText("=1+1"),       "'=1+1");
    assert.equal(mod.escapeCsvText("+SUM(A1)"),   "'+SUM(A1)");
    assert.equal(mod.escapeCsvText("-cmd"),       "'-cmd");
    assert.equal(mod.escapeCsvText("@import"),    "'@import");
  });

  it("escapeCsvText treats leading whitespace / tab / control chars as transparent for formula detection", () => {
    // Leading ordinary whitespace → cell is quoted to preserve it, and the
    // apostrophe prefix sits inside the quoted content.
    assert.equal(mod.escapeCsvText("  =1+1"),      `"'  =1+1"`);
    // A leading TAB also matches /^\s/ (JS regex includes it) → quoted.
    assert.equal(mod.escapeCsvText("\t=HYPERLINK"), `"'\t=HYPERLINK"`);
    // NUL (0x00) is a control char but not matched by /^\s/ → unquoted,
    // apostrophe still prefixed.
    assert.equal(mod.escapeCsvText("\x00=cmd"),     "'\x00=cmd");
  });

  it("escapeCsvText quotes values containing ',', '\"', newline or CR and doubles embedded quotes", () => {
    assert.equal(mod.escapeCsvText("has,comma"),  `"has,comma"`);
    assert.equal(mod.escapeCsvText(`has"quote`),  `"has""quote"`);
    assert.equal(mod.escapeCsvText("line\nbreak"), `"line\nbreak"`);
    assert.equal(mod.escapeCsvText("cr\rbreak"),   `"cr\rbreak"`);
  });

  it("escapeCsvText leaves safe text alone", () => {
    assert.equal(mod.escapeCsvText("Laptop 14-inch"), "Laptop 14-inch");
    assert.equal(mod.escapeCsvText("ASSET-001"),      "ASSET-001");
  });

  it("csvNumeric does not formula-escape negatives", () => {
    assert.equal(mod.csvNumeric(-5),   "-5");
    assert.equal(mod.csvNumeric(0),    "0");
    assert.equal(mod.csvNumeric(1234), "1234");
    assert.equal(mod.csvNumeric(NaN),  "");
    assert.equal(mod.csvNumeric(Infinity), "");
  });

  it("csvDecimal normalises precision", () => {
    assert.equal(mod.csvDecimal(1.5),       "1.50");
    assert.equal(mod.csvDecimal("1234.5"),  "1234.50");
    assert.equal(mod.csvDecimal(-9.99),     "-9.99");
    assert.equal(mod.csvDecimal("abc"),     "");
    // Decimal-like duck-typed object
    const faux = { toFixed: (n: number) => (12.345).toFixed(n) };
    assert.equal(mod.csvDecimal(faux), "12.35");
  });

  it("csvDate renders YYYY-MM-DD; csvDateTime renders ISO-8601", () => {
    assert.equal(mod.csvDate(new Date("2024-06-15T13:00:00Z")), "2024-06-15");
    assert.equal(mod.csvDate("2024-06-15T13:00:00Z"),           "2024-06-15");
    assert.equal(mod.csvDate(new Date("invalid")),              "");
    assert.equal(mod.csvDateTime(new Date("2024-06-15T13:00:00.000Z")), "2024-06-15T13:00:00.000Z");
  });

  it("formatCsvRow joins with commas and ends with \\r\\n; header row escapes headers", () => {
    assert.equal(mod.formatCsvRow(["a", "b", "c"]),                "a,b,c\r\n");
    assert.equal(mod.formatCsvHeaderRow(["Normal", "=INJECTED"]), "Normal,'=INJECTED\r\n");
  });
});

// ===========================================================================
// 2. exportConcurrency slot logic
// ===========================================================================

describe("[586-2] exportConcurrency — slot acquisition and release", async () => {
  const mod = await import("../utils/exportConcurrency.js");
  const { tryAcquireXlsxSlot, releaseXlsxSlot, MAX_CONCURRENT_XLSX, _resetXlsxSlots, _xlsxActiveCount } = mod;

  it("limits to MAX_CONCURRENT_XLSX concurrent acquisitions", () => {
    _resetXlsxSlots();
    const acquired: boolean[] = [];
    for (let i = 0; i < MAX_CONCURRENT_XLSX; i++) acquired.push(tryAcquireXlsxSlot());
    for (const a of acquired) assert.ok(a, "each in-cap acquisition must succeed");
    assert.equal(tryAcquireXlsxSlot(), false, "over-cap acquisition must fail");
    assert.equal(_xlsxActiveCount(), MAX_CONCURRENT_XLSX);
    for (let i = 0; i < MAX_CONCURRENT_XLSX; i++) releaseXlsxSlot();
    assert.equal(_xlsxActiveCount(), 0, "all slots released");
  });

  it("release below zero is a no-op", () => {
    _resetXlsxSlots();
    releaseXlsxSlot();
    releaseXlsxSlot();
    assert.equal(_xlsxActiveCount(), 0);
  });

  it("after release, new acquisition succeeds", () => {
    _resetXlsxSlots();
    assert.ok(tryAcquireXlsxSlot());
    releaseXlsxSlot();
    assert.ok(tryAcquireXlsxSlot());
    releaseXlsxSlot();
  });
});

// ===========================================================================
// 3. Preflight count parity — count === number of iterated rows
// ===========================================================================

describe("[586-3] Preflight count matches iterator output", async () => {
  const { getReportDefinition } = await import("../services/reportingExportService.js");

  // Aggregated reports share one cached aggregation per filter object via
  // cachedAggregate in reportingExportService, so count and iterate are
  // guaranteed to see the same rows even under concurrent writes from
  // parallel test files.
  const AGGREGATED = [
    "assets-by-category",
    "assets-by-department",
    "assets-by-location",
    "purchases-by-vendor",
    "assets-value",
  ] as const;

  for (const rt of AGGREGATED) {
    it(`${rt}: count === rows produced by iterate (strict, memoised)`, async () => {
      const def = getReportDefinition(rt);
      const parse = def.parseFilter({});
      assert.ok(parse.ok, `parseFilter should accept {} for ${rt}`);
      const filter = parse.ok ? parse.filter : {};
      const count = await def.count(filter);
      let n = 0;
      for await (const _row of def.iterate(filter)) { n++; void _row; }
      assert.equal(n, count, `${rt}: iterator yielded ${n} rows but count returned ${count}`);
    });
  }

  // Row-level reports stream from a Prisma cursor; `count` and `iterate` are
  // separate DB round-trips and will race against concurrent writes under
  // parallel test execution.  Strict parity is enforced for a SCOPED filter
  // in [586-4] below (cursor-pagination determinism), which is the correct
  // level to assert this invariant.  The controller also has defence-in-
  // depth row caps that abort / destroy if the race ever produces an
  // over-limit stream.
  it("row-level reports: count returns a non-negative integer", async () => {
    const rowLevel = [
      "assets-inventory", "assets-expiring-warranties",
      "stock-summary", "stock-movements",
      "purchases-summary", "purchases-outstanding",
      "assignments-history", "maintenance-records",
    ] as const;
    for (const rt of rowLevel) {
      const def = getReportDefinition(rt);
      const parse = def.parseFilter({});
      assert.ok(parse.ok, `parseFilter should accept {} for ${rt}`);
      const filter = parse.ok ? parse.filter : {};
      const count = await def.count(filter);
      assert.ok(Number.isInteger(count) && count >= 0, `${rt}: count must be a non-negative integer`);
    }
  });
});

// ===========================================================================
// 4. Cursor pagination determinism
// ===========================================================================

describe("[586-4] Cursor pagination is deterministic (no skip, no duplicate)", async () => {
  it("iterating a single-category assets query never skips or duplicates across page boundary", async () => {
    const { getReportDefinition } = await import("../services/reportingExportService.js");
    const t = ts();
    const catId = await dbCreateCat(`PagCat${t}`);
    // Create 750 assets (page size is 500, so at least one page boundary).
    for (let i = 0; i < 750; i++) {
      await dbCreateAsset({ catId, tag: `PAG${t}-${i.toString().padStart(4, "0")}` });
    }
    const def = getReportDefinition("assets-inventory");
    const filter = def.parseFilter({ categoryId: catId });
    assert.ok(filter.ok);
    const got = new Set<string>();
    for await (const row of def.iterate(filter.ok ? filter.filter : {})) {
      assert.ok(!got.has(row.id), `duplicate id ${row.id}`);
      got.add(row.id);
    }
    assert.equal(got.size, 750, "all 750 rows should be yielded exactly once");
    assert.equal(await def.count(filter.ok ? filter.filter : {}), 750, "count uses the same filter");
  });
});

// ===========================================================================
// 5. Controller-level CSV flow — ADMIN/IT_STAFF access is granted by the
//    route middleware; the handler itself does not authenticate.  We call
//    the handler directly to exercise the authorized path end-to-end.
// ===========================================================================

describe("[586-5] CSV export — happy path, headers, formula-injection, filters", async () => {
  const { getReportExportHandler } = await import("../controllers/reportingExportController.js");

  it("assets-inventory CSV: correct Content-Type, Disposition and header row", async () => {
    const t = ts();
    const catId = await dbCreateCat(`CSVHap${t}`);
    await dbCreateAsset({ catId, tag: `CSVHAP${t}`, name: "Normal Laptop" });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-inventory" }, { categoryId: catId }), res as unknown as import("express").Response);

    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader("content-type"), "text/csv; charset=utf-8");
    const disp = String(res.getHeader("content-disposition") ?? "");
    assert.match(disp, /attachment; filename="assets-inventory-/);
    assert.match(disp, /\.csv"$/);
    assert.equal(res.getHeader("cache-control"), "no-store");
    const body = csvBody(res);
    const lines = body.split("\r\n");
    assert.equal(lines[0], "Asset Tag,Serial Number,Name,Category,Manufacturer,Model,Status,Condition,Department,Location,Current Assignee,Purchase Date,Purchase Cost,Warranty Expiry,Registered At");
    // body ends with a trailing empty element after the final \r\n of the last row
    assert.equal(lines[lines.length - 1], "");
  });

  it("assets-inventory CSV: formula-injection values are neutralised in user text", async () => {
    const t = ts();
    const catId = await dbCreateCat(`CSVFmt${t}`);
    // Dangerous name AND a value with embedded double-quote so we also exercise the quoting branch.
    await dbCreateAsset({ catId, tag: `CSVFMT${t}`, name: `=cmd|'/c calc'!A1` });
    await dbCreateAsset({ catId, tag: `CSVFMT${t}DQ`, name: `+evil"has-dquote` });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-inventory" }, { categoryId: catId }), res as unknown as import("express").Response);

    const body = csvBody(res);
    // No raw leading formula char at the start of any cell (parse the whole body).
    for (const line of body.split("\r\n").slice(1)) {
      if (!line) continue;
      const cells = parseCsvLine(line);
      for (const cell of cells) {
        assert.ok(!/^\s*[=+\-@]/.test(cell), `unprotected formula cell: ${cell}`);
      }
    }
    // Round-trip the first dangerous row back through the parser and check its
    // Name cell begins with a literal apostrophe and preserves the original text.
    const dataLines = body.split("\r\n").filter(Boolean).slice(1);
    const nameCells = dataLines.map((l) => parseCsvLine(l)[2]);
    assert.ok(nameCells.includes(`'=cmd|'/c calc'!A1`),
      `cell did not match expected neutralised form; got nameCells=${JSON.stringify(nameCells)}`);
    assert.ok(nameCells.includes(`'+evil"has-dquote`),
      `cell with embedded double quote did not match; got nameCells=${JSON.stringify(nameCells)}`);
  });

  it("assets-inventory CSV: decimal purchaseCost has two fraction digits", async () => {
    const t = ts();
    const catId = await dbCreateCat(`CSVDec${t}`);
    await dbCreateAsset({ catId, tag: `CSVDEC${t}`, purchaseCost: 1234.5 });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-inventory" }, { categoryId: catId }), res as unknown as import("express").Response);

    const lines = csvBody(res).split("\r\n");
    assert.ok(lines.length >= 2);
    const row = parseCsvLine(lines[1]!);
    // Purchase Cost is column index 12 (0-based).
    assert.equal(row[12], "1234.50");
  });

  it("assets-inventory CSV: null purchaseCost renders as empty cell", async () => {
    const t = ts();
    const catId = await dbCreateCat(`CSVNull${t}`);
    await dbCreateAsset({ catId, tag: `CSVNULL${t}` });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-inventory" }, { categoryId: catId }), res as unknown as import("express").Response);

    const lines = csvBody(res).split("\r\n");
    const row = parseCsvLine(lines[1]!);
    assert.equal(row[12], "", "null purchaseCost must be empty");
    assert.equal(row[1],  "", "null serialNumber must be empty");
  });

  it("stock-movements CSV: dateFrom/dateTo narrows the result set", async () => {
    const t = ts();
    const stockId = await dbCreateStockItem({ name: `SM${t}`, sku: `SM${t}` });
    // Three movements: one before, one in-window, one after.
    const inserts = [
      ["2024-01-15T10:00:00Z",  5,  0,  5],
      ["2024-02-15T10:00:00Z",  3,  5,  8],
      ["2024-03-15T10:00:00Z", -2,  8,  6],
    ] as const;
    for (const [when, qty, before, after] of inserts) {
      const r = await pool.query<{ id: string }>(
        `INSERT INTO stock_movements
           ("stockItemId", "movementType", quantity, "quantityBefore", "quantityAfter", "createdAt")
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [stockId, qty > 0 ? "PURCHASE" : "ISSUE", qty, before, after, when],
      );
      createdMovementIds.push(r.rows[0]!.id);
    }

    const res = new MockResponse();
    await getReportExportHandler(makeReq(
      { reportType: "stock-movements" },
      { dateFrom: "2024-02-01", dateTo: "2024-02-28", stockItemId: stockId },
    ), res as unknown as import("express").Response);

    assert.equal(res.statusCode, 200);
    const lines = csvBody(res).split("\r\n").filter(Boolean);
    // 1 header + 1 data row
    assert.equal(lines.length, 2, `expected exactly 1 movement in window; got ${lines.length - 1}`);
    const disp = String(res.getHeader("content-disposition") ?? "");
    assert.match(disp, /stock-movements-20240201-to-20240228\.csv/);
  });

  it("assignments-history CSV: state=open filters to unreturned assignments", async () => {
    const t = ts();
    const catId = await dbCreateCat(`AH${t}`);
    const assetA = await dbCreateAsset({ catId, tag: `AHO${t}A` });
    const assetB = await dbCreateAsset({ catId, tag: `AHO${t}B` });
    const emp    = await dbCreateEmployee(`AHO${t}`, `aho${t}@test.local`);

    await dbCreateAssignment({
      assetId: assetA, employeeId: emp, assignedAt: "2024-05-01T00:00:00Z",
    });
    await dbCreateAssignment({
      assetId: assetB, employeeId: emp,
      assignedAt: "2024-05-02T00:00:00Z", returnedAt: "2024-05-10T00:00:00Z",
    });

    const res = new MockResponse();
    await getReportExportHandler(makeReq(
      { reportType: "assignments-history" },
      { state: "open", employeeId: emp },
    ), res as unknown as import("express").Response);

    const lines = csvBody(res).split("\r\n").filter(Boolean);
    assert.equal(lines.length, 2, "exactly one open assignment expected");
  });

  it("maintenance-records CSV: status filter narrows rows; cost preserves two decimals", async () => {
    const t = ts();
    const catId = await dbCreateCat(`MRec${t}`);
    const assetA = await dbCreateAsset({ catId, tag: `MR${t}A` });
    const assetB = await dbCreateAsset({ catId, tag: `MR${t}B` });
    await dbCreateMaintenance({ assetId: assetA, reportedDate: "2024-07-01", status: "REPORTED" });
    await dbCreateMaintenance({ assetId: assetB, reportedDate: "2024-07-02",
      status: "RESOLVED", resolvedDate: "2024-07-05", repairCost: 42.5 });

    const res = new MockResponse();
    await getReportExportHandler(makeReq(
      { reportType: "maintenance-records" },
      { status: "RESOLVED", dateFrom: "2024-07-01", dateTo: "2024-07-31" },
    ), res as unknown as import("express").Response);

    const lines = csvBody(res).split("\r\n").filter(Boolean);
    // Header + 1 resolved row.
    assert.ok(lines.length >= 2, "at least one resolved row should be present");
    const resolvedRow = lines.slice(1).find((l) => l.includes("RESOLVED"));
    assert.ok(resolvedRow, "a RESOLVED row should be in the output");
    const cells = parseCsvLine(resolvedRow!);
    // Repair Cost is column 9 (0-based) in maintenance-records (Asset Tag, Asset Name, Status, Reported, Started, Resolved, Technician, Assigned To, Created By, Repair Cost).
    assert.equal(cells[9], "42.50");
  });

  it("purchases-outstanding CSV: only CONFIRMED purchases with open lines appear", async () => {
    const t = ts();
    const vendor  = await dbCreateVendor(`PV${t}`);
    const stockId = await dbCreateStockItem({ name: `PS${t}`, sku: `PS${t}` });

    // CONFIRMED with outstanding line -> included
    const purA = await dbCreatePurchase({
      vendorId: vendor, referenceNumber: `PA-${t}`,
      purchaseDate: "2024-08-01", totalAmount: 50, status: "CONFIRMED",
    });
    await dbCreatePurchaseItem({
      purchaseId: purA, stockItemId: stockId,
      description: "openline", quantity: 10, unitCost: 5, totalCost: 50, quantityReceived: 3,
    });

    // DRAFT with open line -> excluded
    const purB = await dbCreatePurchase({
      vendorId: vendor, referenceNumber: `PB-${t}`,
      purchaseDate: "2024-08-02", totalAmount: 30, status: "DRAFT",
    });
    await dbCreatePurchaseItem({
      purchaseId: purB, stockItemId: stockId,
      description: "draftline", quantity: 6, unitCost: 5, totalCost: 30, quantityReceived: 0,
    });

    // CONFIRMED but fully received -> excluded
    const purC = await dbCreatePurchase({
      vendorId: vendor, referenceNumber: `PC-${t}`,
      purchaseDate: "2024-08-03", totalAmount: 30, status: "CONFIRMED",
    });
    await dbCreatePurchaseItem({
      purchaseId: purC, stockItemId: stockId,
      description: "fullline", quantity: 6, unitCost: 5, totalCost: 30, quantityReceived: 6,
    });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "purchases-outstanding" }, {}), res as unknown as import("express").Response);

    const lines = csvBody(res).split("\r\n").filter(Boolean);
    // We do not know how many unrelated outstanding items already exist in the
    // database, so instead verify that:
    //   - the "openline" row is present
    //   - neither "draftline" nor "fullline" is present
    const joined = csvBody(res);
    assert.ok(joined.includes("openline"),   "expected the open line to appear");
    assert.ok(!joined.includes("draftline"), "DRAFT line must not appear");
    assert.ok(!joined.includes("fullline"),  "fully-received line must not appear");
    void lines;
  });

  it("assets-by-category CSV: aggregated report returns header + current category rows", async () => {
    const t = ts();
    const catId = await dbCreateCat(`AGG${t}`);
    await dbCreateAsset({ catId, tag: `AGG${t}` });

    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-by-category" }, {}), res as unknown as import("express").Response);

    assert.equal(res.statusCode, 200);
    const lines = csvBody(res).split("\r\n").filter(Boolean);
    assert.equal(lines[0], "Category ID,Category Name,Asset Count");
    const ourLine = lines.slice(1).find((l) => l.includes(catId));
    assert.ok(ourLine, "our newly-created category must appear");
  });

  it("assets-value CSV: single-row summary produced correctly", async () => {
    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-value" }, {}), res as unknown as import("express").Response);

    assert.equal(res.statusCode, 200);
    const lines = csvBody(res).split("\r\n").filter(Boolean);
    assert.equal(lines[0], "Total Recorded Value,Assets with Cost,Total Assets,Assets without Cost,Coverage Note");
    assert.equal(lines.length, 2, "exactly one data row");
  });
});

// ===========================================================================
// 6. Controller-level XLSX flow
// ===========================================================================

describe("[586-6] XLSX export — ZIP validity, headers, filename", async () => {
  const { getReportExportHandler } = await import("../controllers/reportingExportController.js");

  it("stock-summary XLSX: valid ZIP signature + required OOXML content", async () => {
    const t = ts();
    await dbCreateStockItem({ name: `XSS${t}`, sku: `XSS${t}`, currentQuantity: 5, minimumQuantity: 2 });

    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "stock-summary" }, { format: "xlsx" }),
      res as unknown as import("express").Response,
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.getHeader("content-type"),
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.match(String(res.getHeader("content-disposition")), /\.xlsx"$/);
    assert.equal(res.getHeader("cache-control"), "no-store");
    const buf = res.endData as Buffer;
    assert.ok(Buffer.isBuffer(buf), "XLSX response body must be a Buffer");
    // ZIP local-file-header signature: 0x04034b50 (little-endian 50 4B 03 04)
    assert.equal(buf.readUInt32LE(0), 0x04034b50);
    // End-of-central-directory signature must be present near the tail.
    const tail = buf.slice(buf.length - 22).toString("hex");
    assert.ok(tail.includes("504b0506"),
      "XLSX body must contain EOCD signature near the end");
    // Content length header matches the body length.
    assert.equal(Number(res.getHeader("content-length")), buf.length);
  });

  it("assets-value XLSX: builds and sends a minimal workbook", async () => {
    const res = new MockResponse();
    await getReportExportHandler(makeReq({ reportType: "assets-value" }, { format: "xlsx" }), res as unknown as import("express").Response);

    assert.equal(res.statusCode, 200);
    const buf = res.endData as Buffer;
    assert.ok(Buffer.isBuffer(buf) && buf.length > 0);
    assert.equal(buf.readUInt32LE(0), 0x04034b50);
  });
});

// ===========================================================================
// 7. Size-cap preflight
// ===========================================================================

describe("[586-7] Size-cap preflight — 400 EXPORT_LIMIT_EXCEEDED; no body emitted", async () => {
  it("rejects with 400 and structured payload when count exceeds the CSV limit", async () => {
    const svc  = await import("../services/reportingExportService.js");
    const ctrl = await import("../controllers/reportingExportController.js");

    const def = svc.getReportDefinition("assets-inventory");
    const originalCount = def.count;
    // Stub the count to simulate an over-limit scenario.  We only touch this
    // report type for this test and restore it immediately afterwards.
    (def as unknown as { count: (f: unknown) => Promise<number> }).count =
      async () => ctrl.EXPORT_LIMIT_CSV + 1;
    try {
      const res = new MockResponse();
      await ctrl.getReportExportHandler(
        makeReq({ reportType: "assets-inventory" }, {}),
        res as unknown as import("express").Response,
      );
      assert.equal(res.statusCode, 400);
      const body = res.jsonBody as {
        success: boolean; code: string;
        data: { rowCount: number; limit: number; format: string; reportType: string };
      };
      assert.equal(body.success, false);
      assert.equal(body.code, "EXPORT_LIMIT_EXCEEDED");
      assert.equal(body.data.limit, ctrl.EXPORT_LIMIT_CSV);
      assert.equal(body.data.rowCount, ctrl.EXPORT_LIMIT_CSV + 1);
      assert.equal(body.data.format, "csv");
      assert.equal(body.data.reportType, "assets-inventory");
      // No CSV stream was started.
      assert.equal(res.writes.length, 0);
    } finally {
      (def as unknown as { count: typeof originalCount }).count = originalCount;
    }
  });

  it("XLSX uses its own (lower) limit; preflight rejects correctly", async () => {
    const svc  = await import("../services/reportingExportService.js");
    const ctrl = await import("../controllers/reportingExportController.js");

    const def = svc.getReportDefinition("stock-summary");
    const originalCount = def.count;
    (def as unknown as { count: (f: unknown) => Promise<number> }).count =
      async () => ctrl.EXPORT_LIMIT_XLSX + 1;
    try {
      const res = new MockResponse();
      await ctrl.getReportExportHandler(
        makeReq({ reportType: "stock-summary" }, { format: "xlsx" }),
        res as unknown as import("express").Response,
      );
      assert.equal(res.statusCode, 400);
      const body = res.jsonBody as { code: string; data: { limit: number; format: string } };
      assert.equal(body.code, "EXPORT_LIMIT_EXCEEDED");
      assert.equal(body.data.limit, ctrl.EXPORT_LIMIT_XLSX);
      assert.equal(body.data.format, "xlsx");
    } finally {
      (def as unknown as { count: typeof originalCount }).count = originalCount;
    }
  });

  it("limits are set to the approved values (50 000 CSV, 20 000 XLSX)", async () => {
    const ctrl = await import("../controllers/reportingExportController.js");
    assert.equal(ctrl.EXPORT_LIMIT_CSV,  50_000);
    assert.equal(ctrl.EXPORT_LIMIT_XLSX, 20_000);
  });
});

// ===========================================================================
// 8. XLSX concurrency limit
// ===========================================================================

describe("[586-8] XLSX concurrency — 503 Service Unavailable when at capacity", async () => {
  it("returns 503 with Retry-After when the slot pool is full", async () => {
    const conc = await import("../utils/exportConcurrency.js");
    const ctrl = await import("../controllers/reportingExportController.js");

    conc._resetXlsxSlots();
    for (let i = 0; i < conc.MAX_CONCURRENT_XLSX; i++) {
      assert.ok(conc.tryAcquireXlsxSlot(), `pre-acquire slot ${i}`);
    }
    try {
      const res = new MockResponse();
      await ctrl.getReportExportHandler(
        makeReq({ reportType: "assets-value" }, { format: "xlsx" }),
        res as unknown as import("express").Response,
      );
      assert.equal(res.statusCode, 503);
      assert.equal(res.getHeader("retry-after"), "10");
      const body = res.jsonBody as { code: string; data: { maxConcurrent: number } };
      assert.equal(body.code, "EXPORT_CONCURRENCY_LIMIT");
      assert.equal(body.data.maxConcurrent, conc.MAX_CONCURRENT_XLSX);
    } finally {
      conc._resetXlsxSlots();
    }
  });

  it("CSV exports are not gated by the XLSX concurrency limit", async () => {
    const conc = await import("../utils/exportConcurrency.js");
    const ctrl = await import("../controllers/reportingExportController.js");
    conc._resetXlsxSlots();
    for (let i = 0; i < conc.MAX_CONCURRENT_XLSX; i++) conc.tryAcquireXlsxSlot();
    try {
      const res = new MockResponse();
      await ctrl.getReportExportHandler(
        makeReq({ reportType: "assets-value" }, {}),
        res as unknown as import("express").Response,
      );
      assert.equal(res.statusCode, 200, "CSV must succeed even when XLSX pool is full");
      assert.equal(res.getHeader("content-type"), "text/csv; charset=utf-8");
    } finally {
      conc._resetXlsxSlots();
    }
  });
});

// ===========================================================================
// 9. Invalid-parameter rejection
// ===========================================================================

describe("[586-9] Invalid parameters are rejected with 400", async () => {
  const { getReportExportHandler } = await import("../controllers/reportingExportController.js");

  it("unknown reportType → 400", async () => {
    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "unknown-report" }, {}),
      res as unknown as import("express").Response,
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.writes.length, 0);
  });

  it("invalid format → 400", async () => {
    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "assets-value" }, { format: "pdf" }),
      res as unknown as import("express").Response,
    );
    assert.equal(res.statusCode, 400);
  });

  it("invalid date format → 400", async () => {
    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "stock-movements" }, { dateFrom: "15/06/2024" }),
      res as unknown as import("express").Response,
    );
    assert.equal(res.statusCode, 400);
  });

  it("non-UUID categoryId on assets-inventory → 400", async () => {
    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "assets-inventory" }, { categoryId: "not-a-uuid" }),
      res as unknown as import("express").Response,
    );
    assert.equal(res.statusCode, 400);
  });

  it("unknown filter key on assets-inventory is ignored → 200", async () => {
    // `.strict()` is not applied globally — assets-inventory uses a non-strict
    // object which silently drops unknown keys.  This test documents that
    // behaviour so a future change is caught: additional keys are ignored,
    // not rejected.
    const res = new MockResponse();
    await getReportExportHandler(
      makeReq({ reportType: "assets-inventory" }, { bogus: "x" }),
      res as unknown as import("express").Response,
    );
    // Current behaviour: 200 (unknown keys ignored).  If we later tighten the
    // schema to .strict(), update this expectation together with the service.
    assert.equal(res.statusCode, 200);
  });
});

// ===========================================================================
// 10. HTTP authorization — 401 without auth on the export route
// ===========================================================================

describe("[586-10] HTTP authorization — /exports/:reportType requires auth", async () => {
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

  it("GET /api/reports/exports/assets-inventory → 401 without auth", async () => {
    const r = await get("/api/reports/exports/assets-inventory");
    assert.equal(r.status, 401);
  });

  it("GET /api/reports/exports/assets-inventory → not 404 (route is mounted)", async () => {
    const r = await get("/api/reports/exports/assets-inventory");
    assert.notEqual(r.status, 404);
  });

  it("GET /api/reports/exports/assets-inventory?format=xlsx → 401 without auth (format does not bypass auth)", async () => {
    const r = await get("/api/reports/exports/assets-inventory?format=xlsx");
    assert.equal(r.status, 401);
  });
});

// ===========================================================================
// 11. Regression — 5.8.1–5.8.5 endpoints still return 401 without auth
// ===========================================================================

describe("[586-11] Regression — existing reporting endpoints still require auth", async () => {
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
    // 5.8.1
    "/api/reports/assets/summary",
    "/api/reports/assets/by-category",
    "/api/reports/assets/by-department",
    "/api/reports/assets/by-location",
    "/api/reports/assets/expiring-warranties",
    "/api/reports/assets/value",
    // 5.8.2
    "/api/reports/stock/summary",
    "/api/reports/stock/movements",
    "/api/reports/purchases/summary",
    "/api/reports/purchases/outstanding",
    "/api/reports/purchases/by-vendor",
    // 5.8.3
    "/api/reports/assignments/summary",
    "/api/reports/maintenance/summary",
    "/api/reports/maintenance/workload",
    // 5.8.4
    "/api/reports/assets/00000000-0000-0000-0000-000000000000/lifecycle",
    // 5.8.5
    "/api/reports/dashboard",
  ];
  for (const ep of endpoints) {
    it(`${ep} → 401 without auth`, async () => {
      const r = await get(ep);
      assert.equal(r.status, 401, `expected 401 for ${ep}, got ${r.status}`);
    });
  }
});

// ===========================================================================
// Shared helper — minimal CSV row parser for test assertions
// ===========================================================================

/**
 * Parses one CSV line produced by csvWriter.  Supports double-quoted cells
 * with embedded commas, "" escapes, CR/LF-in-quotes.  Line terminator stripped
 * before passing.
 */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    let cell = "";
    if (line[i] === '"') {
      i++;
      for (;;) {
        if (i >= n) break;
        const ch = line[i]!;
        if (ch === '"') {
          if (i + 1 < n && line[i + 1] === '"') { cell += '"'; i += 2; continue; }
          i++;
          break;
        }
        cell += ch;
        i++;
      }
    } else {
      while (i < n && line[i] !== ",") { cell += line[i]!; i++; }
    }
    out.push(cell);
    if (i < n && line[i] === ",") i++;
    else break;
  }
  // Trailing comma case (empty last cell).
  if (line.endsWith(",")) out.push("");
  return out;
}

// ===========================================================================
// 12. Exact row-limit boundaries
// ===========================================================================

type ExpressResponse = import("express").Response;

/** Temporarily overrides parts of a report definition. */
async function withStub(
  reportType: "assets-value" | "assets-inventory",
  stub: Record<string, unknown>,
  fn: () => Promise<void>,
): Promise<void> {
  const { getReportDefinition } = await import("../services/reportingExportService.js");
  const def = getReportDefinition(reportType) as unknown as Record<string, unknown>;
  const original = { ...def };
  Object.assign(def, stub);
  try { await fn(); } finally { Object.assign(def, original); }
}

const VALUE_ROW = { totalValue: "1.00", coveredAssets: 1, totalAssets: 1, uncoveredAssets: 0, note: "n" };

/** Preflight reports a count within the limit; the iterator yields `n` rows. */
function rowsStub(n: number) {
  return {
    count: async () => 1,
    iterate: async function* () { for (let i = 0; i < n; i++) yield VALUE_ROW; },
  };
}

describe("[586-12] Exact row-limit boundaries", async () => {
  const ctrl = await import("../controllers/reportingExportController.js");
  const conc = await import("../utils/exportConcurrency.js");
  const run = async (format: string) => {
    const res = new MockResponse();
    await ctrl.getReportExportHandler(
      makeReq({ reportType: "assets-value" }, { format }), res as unknown as ExpressResponse);
    return res;
  };

  it("XLSX: exactly 20,000 rows succeed and all are in the worksheet", async () => {
    await withStub("assets-value", { ...rowsStub(20_000), count: async () => 20_000 }, async () => {
      const res = await run("xlsx");
      assert.equal(res.statusCode, 200);
      const { inflateRawSync } = await import("node:zlib");
      const buf = res.endData as Buffer;
      const nameAt = buf.indexOf("xl/worksheets/sheet1.xml");
      const size = buf.readUInt32LE(nameAt - 30 + 18);
      const start = nameAt + "xl/worksheets/sheet1.xml".length;
      const xml = inflateRawSync(buf.subarray(start, start + size)).toString("utf8");
      assert.equal(xml.split("<row ").length - 1, 20_001, "header + 20,000 rows");
    });
  });

  it("XLSX: row 20,001 is rejected even when the preflight count passed", async () => {
    await withStub("assets-value", rowsStub(20_001), async () => {
      const res = await run("xlsx");
      assert.equal(res.statusCode, 400);
      const body = res.jsonBody as { code: string; data: { rowCount: number } };
      assert.equal(body.code, "EXPORT_LIMIT_EXCEEDED");
      assert.equal(body.data.rowCount, 20_001);
      assert.equal(res.endData, null);
      assert.equal(conc._xlsxActiveCount(), 0);
    });
  });

  it("CSV: exactly 50,000 rows succeed", async () => {
    await withStub("assets-value", { ...rowsStub(50_000), count: async () => 50_000 }, async () => {
      const res = await run("csv");
      assert.equal(res.writes.length, 50_001);
      assert.equal(res.destroyed, false);
    });
  });

  it("CSV: row 50,001 aborts the download instead of ending it normally", async () => {
    await withStub("assets-value", rowsStub(50_001), async () => {
      const res = await run("csv");
      assert.equal(res.writes.length, 50_001, "header + 50,000 rows, never more");
      assert.equal(res.destroyed, true);
    });
  });
});

// ===========================================================================
// 13. Pagination under concurrent writes
// ===========================================================================

describe("[586-13] Pagination under concurrent writes", async () => {
  const { getReportDefinition } = await import("../services/reportingExportService.js");

  /** Seeds 750 assets and runs `mutate` once the first 500-row page is consumed. */
  async function iterateWith(mutate: (ctx: { lastId: string; catId: string; tag: string }) => Promise<void>) {
    const tag = `KS${ts()}${Math.random().toString(36).slice(2, 6)}`;
    const catId = await dbCreateCat(tag);
    const seeded = await pool.query<{ id: string }>(
      `INSERT INTO assets ("assetTag", name, "categoryId", status, condition, "updatedAt")
       SELECT $1 || '-' || g, 'ks', $2, 'AVAILABLE', 'NEW', NOW() FROM generate_series(1, 750) g RETURNING id`,
      [tag, catId]);
    const seededIds = seeded.rows.map((r) => r.id);
    createdAssetIds.push(...seededIds);
    const def = getReportDefinition("assets-inventory");
    const parsed = def.parseFilter({ categoryId: catId, status: "AVAILABLE" });
    assert.ok(parsed.ok);
    const ids: string[] = [];
    for await (const row of def.iterate(parsed.ok ? parsed.filter : {})) {
      ids.push(row.id);
      if (ids.length === 500) await mutate({ lastId: row.id, catId, tag });
    }
    assert.equal(new Set(ids).size, ids.length, "no duplicates");
    return { ids, seededIds };
  }

  it("deleting the last row of a page does not end the export early", async () => {
    const { ids, seededIds } = await iterateWith(async ({ lastId }) => {
      await pool.query(`DELETE FROM assets WHERE id = $1`, [lastId]);
    });
    assert.deepEqual([...ids].sort(), [...seededIds].sort());
  });

  it("the last row of a page leaving the filter does not skip the next row", async () => {
    const { ids, seededIds } = await iterateWith(async ({ lastId }) => {
      await pool.query(`UPDATE assets SET status = 'RETIRED' WHERE id = $1`, [lastId]);
    });
    assert.deepEqual([...ids].sort(), [...seededIds].sort());
  });

  it("not a snapshot: a concurrent insert appears only if its UUID sorts after the cursor", async () => {
    const { randomUUID } = await import("node:crypto");
    const behind = "00000000" + randomUUID().slice(8);
    const ahead  = "ffffffff" + randomUUID().slice(8);
    const { ids, seededIds } = await iterateWith(async ({ catId, tag }) => {
      for (const id of [behind, ahead]) {
        await pool.query(
          `INSERT INTO assets (id, "assetTag", name, "categoryId", status, condition, "updatedAt")
           VALUES ($1, $2, 'ks', $3, 'AVAILABLE', 'NEW', NOW())`, [id, `${tag}-${id.slice(0, 8)}`, catId]);
        createdAssetIds.push(id);
      }
    });
    assert.ok(!ids.includes(behind));
    assert.ok(ids.includes(ahead));
    assert.ok(seededIds.every((id) => ids.includes(id)), "every pre-existing row is returned");
  });
});

// ===========================================================================
// 14. Failure handling, slot release and role access over real HTTP
// ===========================================================================

describe("[586-14] Failures, slot release and role access", async () => {
  const http = (await import("node:http")).default;
  const ctrl = await import("../controllers/reportingExportController.js");
  const conc = await import("../utils/exportConcurrency.js");
  const { createSession } = await import("../services/sessionService.js");
  const { env } = await import("../utils/env.js");

  let server: import("node:http").Server;
  let port = 0;
  const userIds: string[] = [];
  const cookies: Record<string, string> = {};

  before(async () => {
    const t = ts();
    for (const role of ["ADMIN", "IT_STAFF", "NONE"]) {
      const u = await pool.query<{ id: string }>(
        `INSERT INTO users (username, email, "passwordHash", "updatedAt") VALUES ($1, $2, 'unusable', NOW()) RETURNING id`,
        [`x586_${role}_${t}`, `x586_${role}_${t}@test.local`]);
      const id = u.rows[0]!.id;
      userIds.push(id);
      if (role !== "NONE") {
        const r = await pool.query(
          `INSERT INTO user_roles ("userId", "roleId") SELECT $1, id FROM roles WHERE name = $2`, [id, role]);
        assert.equal(r.rowCount, 1, `role ${role} must be seeded`);
      }
      cookies[role] = `${env.SESSION_COOKIE_NAME}=${(await createSession(id)).token}`;
    }
    const app = (await import("../app.js")).default;
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as import("node:net").AddressInfo).port;
  });

  after(async () => {
    server.closeAllConnections();
    server.close();
    await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [userIds]);
  });

  function get(path: string, role: string): Promise<{ status: number; type: string; body: string; complete: boolean }> {
    return new Promise((resolve, reject) => {
      const req = http.get({ host: "127.0.0.1", port, path, headers: { Cookie: cookies[role]! } }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("error", () => { /* aborted downloads are asserted through `complete` */ });
        res.on("close", () => resolve({
          status: res.statusCode ?? 0, type: String(res.headers["content-type"]),
          body: Buffer.concat(chunks).toString("latin1"), complete: res.complete,
        }));
      });
      req.on("error", reject);
    });
  }

  async function waitFor(check: () => boolean): Promise<void> {
    const deadline = Date.now() + 5000;
    while (!check()) {
      assert.ok(Date.now() < deadline, "condition not met within 5s");
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  for (const role of ["ADMIN", "IT_STAFF"]) {
    it(`${role} can export CSV and XLSX`, async () => {
      const csv = await get("/api/reports/exports/assets-value", role);
      assert.equal(csv.status, 200);
      assert.match(csv.type, /text\/csv/);
      const xlsx = await get("/api/reports/exports/assets-value?format=xlsx", role);
      assert.equal(xlsx.status, 200);
      assert.ok(xlsx.body.startsWith("PK"));
    });
  }

  it("an authenticated user without reports.export gets 403", async () => {
    assert.equal((await get("/api/reports/exports/assets-value", "NONE")).status, 403);
  });

  it("CSV: a mid-stream failure aborts the download with no second response", async () => {
    const unexpected: unknown[] = [];
    const onError = (e: unknown) => unexpected.push(e);
    const logged: string[] = [];
    const realError = console.error;
    console.error = (...args: unknown[]) => { logged.push(args.map(String).join(" ")); };
    process.on("uncaughtException", onError);
    try {
      await withStub("assets-value", {
        iterate: async function* () {
          yield VALUE_ROW;
          await new Promise((r) => setTimeout(r, 30));
          throw new Error("simulated database failure");
        },
      }, async () => {
        const r = await get("/api/reports/exports/assets-value", "ADMIN");
        assert.equal(r.status, 200);
        assert.equal(r.complete, false, "client must see a broken download");
        assert.ok(!r.body.includes("Internal server error"));
      });
      await new Promise((r) => setTimeout(r, 50));
    } finally {
      process.off("uncaughtException", onError);
      console.error = realError;
    }
    assert.equal(unexpected.length, 0);
    assert.equal(logged.filter((l) => l.includes("simulated database failure")).length, 1);
    assert.ok(!logged.some((l) => l.includes("Cannot set headers")));
  });

  it("CSV: iteration stops when the client disconnects", async () => {
    let produced = 0;
    let finished = false;
    await withStub("assets-value", {
      iterate: async function* () {
        try {
          for (;;) { produced++; yield VALUE_ROW; await new Promise((r) => setTimeout(r, 5)); }
        } finally { finished = true; }
      },
    }, async () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/api/reports/exports/assets-value", headers: { Cookie: cookies.ADMIN! } },
        (res) => { res.on("error", () => {}); res.once("data", () => req.destroy()); });
      req.on("error", () => {});
      await waitFor(() => finished);
    });
    assert.ok(produced < 1000);
  });

  it("XLSX: slot is released after a database error", async () => {
    conc._resetXlsxSlots();
    await withStub("assets-value", {
      iterate: async function* () {
        assert.equal(conc._xlsxActiveCount(), 1);
        yield VALUE_ROW;
        throw new Error("simulated database failure");
      },
    }, async () => {
      await assert.rejects(ctrl.getReportExportHandler(
        makeReq({ reportType: "assets-value" }, { format: "xlsx" }),
        new MockResponse() as unknown as ExpressResponse), /simulated database failure/);
    });
    assert.equal(conc._xlsxActiveCount(), 0);
  });

  it("XLSX: slot is released after a workbook-generation failure", async () => {
    conc._resetXlsxSlots();
    // An undefined header makes buildXlsxBuffer itself throw.
    await withStub("assets-value", { columns: [{ header: undefined, kind: "text", extract: () => "x" }] }, async () => {
      await assert.rejects(ctrl.getReportExportHandler(
        makeReq({ reportType: "assets-value" }, { format: "xlsx" }),
        new MockResponse() as unknown as ExpressResponse), TypeError);
    });
    assert.equal(conc._xlsxActiveCount(), 0);
  });

  it("XLSX: client disconnect stops iteration and releases the slot", async () => {
    conc._resetXlsxSlots();
    let finished = false;
    await withStub("assets-value", {
      iterate: async function* () {
        try {
          for (;;) { yield VALUE_ROW; await new Promise((r) => setTimeout(r, 5)); }
        } finally { finished = true; }
      },
    }, async () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/api/reports/exports/assets-value?format=xlsx", headers: { Cookie: cookies.ADMIN! } });
      req.on("error", () => {});
      await waitFor(() => conc._xlsxActiveCount() === 1);
      req.destroy();
      await waitFor(() => finished && conc._xlsxActiveCount() === 0);
    });
  });
});

// ===========================================================================
// 15. Formula protection on user-entered identifiers
// ===========================================================================

describe("[586-15] User-entered identifiers are formula-protected", async () => {
  it("SKU, Asset Tag and Employee Number are neutralised in every report that shows them", async () => {
    const { REPORT_TYPES, getReportDefinition, renderRowAsCsvCells } = await import("../services/reportingExportService.js");
    let checked = 0;
    for (const rt of REPORT_TYPES) {
      const def = getReportDefinition(rt);
      for (const col of def.columns) {
        if (!["SKU", "Asset Tag", "Employee Number"].includes(col.header)) continue;
        const evil = "=1+1";
        const row = {
          sku: evil, assetTag: evil, stockItem: { sku: evil },
          asset: { assetTag: evil }, employee: { employeeNumber: evil },
        };
        assert.deepEqual(renderRowAsCsvCells({ ...def, columns: [col] }, row), ["'=1+1"], `${rt} / ${col.header}`);
        checked++;
      }
    }
    assert.equal(checked, 7);
  });
});
