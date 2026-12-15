/**
 * F-4 — Import header normalisation is consistent between validation and
 * execution. Regression tests.
 *
 * Before the fix, validation matched uploaded headers tolerantly (trim, ignore
 * trailing "*", case-insensitive) but execution read rawData by the exact
 * template header, so a workbook headed e.g. "first name" passed validation
 * and its values were silently read as blank at execution.
 *
 * Covers:
 *   HN-1  Contract: every column execution reads is a validation field of the
 *         same category, and every non-FK validation field is read by
 *         execution (F-6 Asset Tag and F-7 Status included since their fix).
 *   HN-2  End to end, for all seven import categories and three header styles
 *         (exact template, lower-case without "*", upper-case with spaced
 *         "*"): validate → execute → every supplied value is persisted.
 *   HN-3  Optional columns that are absent or blank still produce null /
 *         defaults (no regressions from the tolerant reader).
 *   HN-4  Ambiguous columns (two headers normalising to one field) are
 *         rejected by validation and abort execution instead of picking one.
 */

import "dotenv/config";
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

import prisma from "../config/database.js";
import { buildXlsxBuffer } from "../utils/xlsxBuilder.js";
import { parseXlsx } from "../utils/xlsxParser.js";
import {
  validateBatch,
  normalizeHeader,
  getImportFieldDefs,
  type ValidationPreview,
} from "../services/importValidationService.js";
import { executeBatch, IMPORT_EXECUTION_COLUMNS } from "../services/importExecutionService.js";
import { IMPORT_CATEGORIES, type ImportCategory } from "../services/importTemplateService.js";
import type { RowDetail } from "../services/importBatchService.js";

// ---------------------------------------------------------------------------
// Sentinels
// ---------------------------------------------------------------------------

const HEX = randomBytes(4).toString("hex");
const TAG = `hn${HEX}`;
let seq = 0;
const n = () => ++seq;

/** Random A–Z string (tag prefixes and codes must be letters). */
function letters(len: number): string {
  return Array.from(randomBytes(len), (b) => String.fromCharCode(65 + (b % 26))).join("");
}

const batchIds: string[] = [];
const created: Record<string, string[]> = {
  asset: [], stockItem: [], employee: [], department: [], location: [], category: [], vendor: [],
};

after(async () => {
  const allIds = Object.values(created).flat();
  await prisma.auditLog.deleteMany({ where: { entityId: { in: allIds } } });
  await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } });
  await prisma.asset.deleteMany({ where: { id: { in: created.asset } } });
  await prisma.stockMovement.deleteMany({ where: { stockItemId: { in: created.stockItem } } });
  await prisma.stockItem.deleteMany({ where: { id: { in: created.stockItem } } });
  await prisma.department.deleteMany({ where: { id: { in: created.department } } });
  await prisma.employee.deleteMany({ where: { id: { in: created.employee } } });
  await prisma.location.deleteMany({ where: { id: { in: created.location } } });
  await prisma.vendor.deleteMany({ where: { id: { in: created.vendor } } });
  await prisma.assetTagSequence.deleteMany({ where: { assetCategoryId: { in: created.category } } });
  await prisma.assetCategory.deleteMany({ where: { id: { in: created.category } } });
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// Header styles
// ---------------------------------------------------------------------------

type Style = "exact" | "lower" | "shouty";
const STYLES: Style[] = ["exact", "lower", "shouty"];

function styled(header: string, style: Style): string {
  const bare = header.replace(/\s*\*\s*$/, "");
  const required = bare !== header;
  switch (style) {
    case "exact":  return header;                                   // "First Name *"
    case "lower":  return bare.toLowerCase();                       // "first name"
    case "shouty": return `${bare.toUpperCase()}${required ? "   *" : ""}`; // "FIRST NAME   *"
  }
}

// ---------------------------------------------------------------------------
// Import runner
// ---------------------------------------------------------------------------

async function importRows(
  category: ImportCategory,
  headers: string[],
  rows: string[][]
): Promise<{ preview: ValidationPreview; status: string; rowResults: Array<{ status: string; createdEntityId: string | null; errorMessage: string | null }> }> {
  const buffer = buildXlsxBuffer({
    sheetName: "Import",
    columns: headers.map((h) => ({ header: h, width: 20 })),
    exampleRows: rows,
  });
  const parsed = parseXlsx(buffer);
  const batch = await prisma.importBatch.create({
    data: {
      fileName: `${TAG}.xlsx`,
      entityType: category,
      totalRows: parsed.rowCount,
      status: "PENDING",
      rows: {
        create: parsed.rows.map((row, i) => ({ rowNumber: i + 2, rawData: row as object, status: "PENDING" })),
      },
    },
    select: { id: true },
  });
  batchIds.push(batch.id);
  const dbRows = (await prisma.importRow.findMany({
    where: { batchId: batch.id },
    orderBy: { rowNumber: "asc" },
  })) as unknown as RowDetail[];
  const preview = await validateBatch(batch.id, category, `${TAG}.xlsx`, dbRows);
  assert.deepEqual(preview.headerIssues.filter((h) => h.severity === "ERROR"), [], "no header errors");
  assert.equal(preview.canProceed, true, JSON.stringify(preview.rows.map((r) => r.issues)));
  const outcome = await executeBatch(batch.id, null);
  const rowResults = await prisma.importRow.findMany({
    where: { batchId: batch.id },
    orderBy: { rowNumber: "asc" },
    select: { status: true, createdEntityId: true, errorMessage: true },
  });
  return { preview, status: outcome.status, rowResults };
}

/** Runs a one-row import and returns the created entity id. */
async function importOne(category: ImportCategory, data: Record<string, string>, style: Style): Promise<string> {
  const headers = Object.keys(data).map((h) => styled(h, style));
  const { status, rowResults } = await importRows(category, headers, [Object.values(data)]);
  assert.equal(status, "COMPLETED", JSON.stringify(rowResults));
  assert.equal(rowResults[0]!.status, "SUCCESS", rowResults[0]!.errorMessage ?? "");
  return rowResults[0]!.createdEntityId!;
}

// ---------------------------------------------------------------------------
// HN-1 Contract between validation and execution
// ---------------------------------------------------------------------------

/**
 * Non-FK validation fields that execution deliberately does not read.
 * Each entry is a documented finding, not an oversight; removing the gap
 * must remove the entry.
 */
const KNOWN_UNREAD: Record<string, string> = {
  // Empty since F-6 (Asset Tag) and F-7 (Status) were fixed. Any future
  // entry must reference a documented finding.
};

describe("HN-1 validation/execution column contract", () => {
  it("covers every import category", () => {
    assert.deepEqual(Object.keys(IMPORT_EXECUTION_COLUMNS).sort(), [...IMPORT_CATEGORIES].sort());
  });

  for (const category of IMPORT_CATEGORIES) {
    it(`${category}: every column execution reads is a validation field`, () => {
      const valid = new Set(getImportFieldDefs(category).map((d) => d.normalizedHeader));
      for (const header of Object.values(IMPORT_EXECUTION_COLUMNS[category])) {
        assert.ok(valid.has(normalizeHeader(header)), `${category}: "${header}" is not a validation field`);
      }
    });

    it(`${category}: every non-FK validation field is read by execution`, () => {
      const read = new Set(Object.values(IMPORT_EXECUTION_COLUMNS[category]).map(normalizeHeader));
      for (const def of getImportFieldDefs(category)) {
        if (def.isForeignKey) continue; // UUIDs come from resolvedData
        const key = `${category}.${def.field}`;
        if (key in KNOWN_UNREAD) {
          assert.ok(!read.has(def.normalizedHeader), `${key} is now read — remove it from KNOWN_UNREAD`);
          continue;
        }
        assert.ok(read.has(def.normalizedHeader), `${key} ("${def.templateHeader}") is validated but never read`);
      }
    });
  }

  it("execution reads uploaded columns only through the header matcher", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const src = readFileSync(
      fileURLToPath(new URL("../services/importExecutionService.ts", import.meta.url)),
      "utf8"
    );
    // Exact-key reads remain only for internal, service-injected keys.
    const exactReads = [
      ...[...src.matchAll(/\bstr\(rawData,\s*"([^"]+)"\)/g)].map((m) => m[1]!),
      ...[...src.matchAll(/\brawData\[\s*"([^"]+)"\s*\]/g)].map((m) => m[1]!),
      ...[...src.matchAll(/\brawData\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]!),
    ];
    // Sanity: the scan does find the one internal key the service injects.
    assert.ok(exactReads.includes("_assetTag"), `scan found: ${JSON.stringify(exactReads)}`);
    for (const key of exactReads) assert.ok(key.startsWith("_"), `exact-key read of uploaded column "${key}"`);
  });
});

// ---------------------------------------------------------------------------
// HN-2 End to end, every category × header style
// ---------------------------------------------------------------------------

describe("HN-2 every supplied value survives execution, for any header style", () => {
  for (const style of STYLES) {
    describe(`style: ${style}`, () => {
      it("serialized_assets", async () => {
        const prefix = letters(5);
        const cat = await prisma.assetCategory.create({
          data: { name: `${TAG} sercat ${n()}`, tagPrefix: prefix, isSerialized: true },
          select: { id: true, name: true },
        });
        created.category.push(cat.id);
        const id = await importOne("serialized_assets", {
          "Asset Name *": `${TAG} laptop ${n()}`,
          "Category Name *": cat.name,
          "Condition *": "GOOD",
          "Manufacturer Serial Number": `${TAG}-SN-${seq}`,
          "Manufacturer": "Lenovo",
          "Model": "T14",
          "Purchase Date": "2026-01-15",
          "Purchase Cost": "1234.50",
          "Warranty Expiry Date": "2028-01-15",
          "Notes": "imported note",
          "Asset Tag": `${prefix}-2026-0007`,
        }, style);
        created.asset.push(id);
        const a = await prisma.asset.findUniqueOrThrow({ where: { id } });
        assert.ok(a.name.startsWith(`${TAG} laptop`));
        assert.equal(a.categoryId, cat.id);
        assert.equal(a.condition, "GOOD");
        assert.equal(a.serialNumber, `${TAG}-SN-${seq}`);
        assert.equal(a.manufacturer, "Lenovo");
        assert.equal(a.model, "T14");
        assert.equal(a.purchaseDate!.toISOString().slice(0, 10), "2026-01-15");
        assert.equal(a.purchaseCost!.toFixed(2), "1234.50");
        assert.equal(a.warrantyExpiryDate!.toISOString().slice(0, 10), "2028-01-15");
        assert.equal(a.notes, "imported note");
        assert.equal(a.assetTag, `${prefix}-2026-0007`, "supplied tag preserved (F-6)");
      });

      it("stock_items", async () => {
        const sku = `${TAG}-SKU-${n()}`.toUpperCase();
        const id = await importOne("stock_items", {
          "Item Name *": `${TAG} toner ${seq}`,
          "SKU *": sku,
          "Unit": "box",
          "Minimum Quantity": "5",
          "Opening Quantity": "7",
          "Notes": "stock note",
        }, style);
        created.stockItem.push(id);
        const s = await prisma.stockItem.findUniqueOrThrow({ where: { id } });
        assert.equal(s.name, `${TAG} toner ${seq}`);
        assert.equal(s.sku, sku);
        assert.equal(s.unit, "box");
        assert.equal(s.minimumQuantity, 5);
        assert.equal(s.currentQuantity, 7);
        assert.equal(s.notes, "stock note");
      });

      it("employees", async () => {
        const email = `${TAG}-emp-${n()}@example.test`;
        const id = await importOne("employees", {
          "Employee Number": `${TAG}-E${seq}`,
          "First Name *": "Akosua",
          "Last Name *": `Mensah${seq}`,
          "Email *": email,
          "Phone": "0244000000",
          "Job Title": "Technician",
          "Status": "TRANSFERRED",
        }, style);
        created.employee.push(id);
        const e = await prisma.employee.findUniqueOrThrow({ where: { id } });
        assert.equal(e.employeeNumber, `${TAG}-E${seq}`);
        assert.equal(e.firstName, "Akosua");
        assert.equal(e.lastName, `Mensah${seq}`);
        assert.equal(e.email, email);
        assert.equal(e.phone, "0244000000");
        assert.equal(e.jobTitle, "Technician");
        assert.equal(e.status, "TRANSFERRED", "supplied status persisted (F-7)");
      });

      it("departments (with manager)", async () => {
        const mgr = await prisma.employee.create({
          data: {
            employeeNumber: `${TAG}-M${n()}`,
            firstName: "Kofi",
            lastName: "Manager",
            email: `${TAG}-mgr-${seq}@example.test`,
          },
          select: { id: true, employeeNumber: true },
        });
        created.employee.push(mgr.id);
        const code = `HN${letters(6)}`;
        const id = await importOne("departments", {
          "Department Name *": `${TAG} dept ${seq}`,
          "Department Code *": code,
          "Manager Employee Number": mgr.employeeNumber!,
        }, style);
        created.department.push(id);
        const d = await prisma.department.findUniqueOrThrow({ where: { id } });
        assert.equal(d.name, `${TAG} dept ${seq}`);
        assert.equal(d.code, code);
        assert.equal(d.managerEmployeeId, mgr.id);
      });

      it("locations", async () => {
        const id = await importOne("locations", {
          "Location Name *": `${TAG} store ${n()}`,
          "Building": "Block B",
          "Room": "B-12",
        }, style);
        created.location.push(id);
        const l = await prisma.location.findUniqueOrThrow({ where: { id } });
        assert.equal(l.name, `${TAG} store ${seq}`);
        assert.equal(l.building, "Block B");
        assert.equal(l.room, "B-12");
      });

      it("asset_categories", async () => {
        const prefix = letters(5);
        const id = await importOne("asset_categories", {
          "Category Name *": `${TAG} cat ${n()}`,
          "Is Serialized *": "TRUE",
          "Tag Prefix": prefix,
          "Description": "category description",
        }, style);
        created.category.push(id);
        const c = await prisma.assetCategory.findUniqueOrThrow({ where: { id } });
        assert.equal(c.name, `${TAG} cat ${seq}`);
        assert.equal(c.isSerialized, true, "Is Serialized must not be read as blank/false");
        assert.equal(c.tagPrefix, prefix);
        assert.equal(c.description, "category description");
      });

      it("vendors", async () => {
        const id = await importOne("vendors", {
          "Vendor Name *": `${TAG} vendor ${n()}`,
          "Contact Name": "Yaw Boateng",
          "Email": `${TAG}-v${seq}@example.test`,
          "Phone": "0302000000",
          "Address": "Accra",
        }, style);
        created.vendor.push(id);
        const v = await prisma.vendor.findUniqueOrThrow({ where: { id } });
        assert.equal(v.name, `${TAG} vendor ${seq}`);
        assert.equal(v.contactName, "Yaw Boateng");
        assert.equal(v.email, `${TAG}-v${seq}@example.test`);
        assert.equal(v.phone, "0302000000");
        assert.equal(v.address, "Accra");
      });
    });
  }
});

// ---------------------------------------------------------------------------
// HN-3 Absent / blank optional columns
// ---------------------------------------------------------------------------

describe("HN-3 absent or blank optional columns", () => {
  it("vendors: only the required column present → optional fields null", async () => {
    const id = await importOne("vendors", { "Vendor Name *": `${TAG} minimal ${n()}` }, "lower");
    created.vendor.push(id);
    const v = await prisma.vendor.findUniqueOrThrow({ where: { id } });
    assert.equal(v.contactName, null);
    assert.equal(v.email, null);
    assert.equal(v.address, null);
  });

  it("stock_items: blank optional cells → defaults", async () => {
    const sku = `${TAG}-BLANK-${n()}`.toUpperCase();
    const id = await importOne("stock_items", {
      "Item Name *": `${TAG} blank ${seq}`,
      "SKU *": sku,
      "Unit": "",
      "Minimum Quantity": "",
      "Opening Quantity": "",
      "Notes": "",
    }, "shouty");
    created.stockItem.push(id);
    const s = await prisma.stockItem.findUniqueOrThrow({ where: { id } });
    assert.equal(s.currentQuantity, 0);
    assert.equal(s.notes, null);
  });

  it("asset_categories: FALSE is read as false (not blank)", async () => {
    const id = await importOne("asset_categories", {
      "Category Name *": `${TAG} nonser ${n()}`,
      "Is Serialized *": "false",
    }, "lower");
    created.category.push(id);
    const c = await prisma.assetCategory.findUniqueOrThrow({ where: { id } });
    assert.equal(c.isSerialized, false);
  });
});

// ---------------------------------------------------------------------------
// HN-4 Ambiguous columns
// ---------------------------------------------------------------------------

describe("HN-4 ambiguous columns", () => {
  it("validation rejects two headers that normalise to the same field", async () => {
    const buffer = buildXlsxBuffer({
      sheetName: "Import",
      columns: ["Vendor Name *", "vendor name"].map((h) => ({ header: h, width: 20 })),
      exampleRows: [[`${TAG} a`, `${TAG} b`]],
    });
    const parsed = parseXlsx(buffer);
    const batch = await prisma.importBatch.create({
      data: {
        fileName: `${TAG}.xlsx`, entityType: "vendors", totalRows: 1, status: "PENDING",
        rows: { create: [{ rowNumber: 2, rawData: parsed.rows[0] as object, status: "PENDING" }] },
      },
      select: { id: true },
    });
    batchIds.push(batch.id);
    const rows = (await prisma.importRow.findMany({ where: { batchId: batch.id } })) as unknown as RowDetail[];
    const preview = await validateBatch(batch.id, "vendors", `${TAG}.xlsx`, rows);
    assert.ok(preview.headerIssues.some((h) => h.code === "HEADER_COLLISION"));
    assert.equal(preview.canProceed, false);
  });

  it("execution fails the row instead of guessing when validation was bypassed", async () => {
    const batch = await prisma.importBatch.create({
      data: {
        fileName: `${TAG}.xlsx`, entityType: "vendors", totalRows: 1, status: "PENDING",
        rows: {
          create: [{
            rowNumber: 2,
            rawData: { "Vendor Name *": `${TAG} first ${n()}`, "vendor name": `${TAG} second ${seq}` },
            status: "PENDING",
          }],
        },
      },
      select: { id: true },
    });
    batchIds.push(batch.id);
    // Like the other execution guards, this aborts the batch (it can only
    // happen when validation was bypassed) and records why.
    const outcome = await executeBatch(batch.id, null);
    assert.equal(outcome.status, "FAILED");
    const row = await prisma.importRow.findFirstOrThrow({ where: { batchId: batch.id } });
    assert.notEqual(row.status, "SUCCESS");
    assert.equal(row.createdEntityId, null);
    const b = await prisma.importBatch.findUniqueOrThrow({ where: { id: batch.id } });
    // The existing abort path records a generic, row-numbered message.
    assert.match(b.executionError ?? "", /aborted at row 2/);
    assert.equal(await prisma.vendor.count({ where: { name: { startsWith: `${TAG} first` } } }), 0);
    assert.equal(await prisma.vendor.count({ where: { name: { startsWith: `${TAG} second` } } }), 0);
  });
});
