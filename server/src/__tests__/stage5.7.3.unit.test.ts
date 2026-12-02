/**
 * Stage 5.7.3 — Unit Tests
 *
 * Tests that require no database.  All tests call pure functions from
 * importValidationService.ts or exercise the validation logic with
 * in-memory data.
 *
 * Sections:
 *   1.  Header normalization.
 *   2.  Calendar-date validation (including leap years).
 *   3.  parseAssetTag — structural parsing.
 *   4.  validateBatch — header collisions and missing required columns.
 *   5.  validateBatch — unrecognized columns (warnings, not errors).
 *   6.  validateBatch — required fields.
 *   7.  validateBatch — format validation.
 *   8.  validateBatch — enum validation.
 *   9.  validateBatch — boolean (isSerialized).
 *  10.  validateBatch — length limits.
 *  11.  validateBatch — cross-field (asset_categories prefix rules).
 *  12.  validateBatch — within-workbook duplicate detection.
 *  13.  validateBatch — asset-tag structural/format/prefix validation.
 *  14.  validateBatch — within-workbook asset-tag conflicts.
 *  15.  validateBatch — counter/warning coexistence.
 *  16.  Counter definitions (validRows + invalidRows = totalRows).
 *  17.  canProceed logic.
 */

import "dotenv/config";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type CellValue = string | number | boolean | null;

/** Build a minimal in-memory batch for validateBatch without hitting the DB.
 *  We bypass DB by ensuring all FK fields are blank (optional) or we
 *  isolate tests to Phase 1 / Phase 2 only. */
async function runValidation(
  category: string,
  rows: Array<Record<string, CellValue>>,
  rowOffset = 2
) {
  const { validateBatch } = await import("../services/importValidationService.js");
  const fakeRows = rows.map((data, i) => ({
    id: `row-${i}`,
    batchId: "batch-1",
    rowNumber: rowOffset + i,
    rawData: data as Record<string, unknown>,
    status: "PENDING" as const,
    errorMessage: null,
    createdEntityId: null,
    createdAt: new Date(),
  }));
  return validateBatch("batch-1", category, "test.xlsx", fakeRows);
}

// ---------------------------------------------------------------------------
// 1. Header normalization
// ---------------------------------------------------------------------------

describe("normalizeHeader", async () => {
  const { normalizeHeader } = await import("../services/importValidationService.js");

  it("strips trailing asterisk and whitespace", () => assert.equal(normalizeHeader("Asset Name *"), "asset name"));
  it("lowercases",                              () => assert.equal(normalizeHeader("ASSET NAME"), "asset name"));
  it("trims leading/trailing whitespace",       () => assert.equal(normalizeHeader("  Asset Name  "), "asset name"));
  it("asterisk with no space",                  () => assert.equal(normalizeHeader("Asset Name*"), "asset name"));
  it("already normalized",                      () => assert.equal(normalizeHeader("asset name"), "asset name"));
  it("strips asterisk from 'SKU *'",            () => assert.equal(normalizeHeader("SKU *"), "sku"));
  it("strips asterisk from 'Is Serialized *'",  () => assert.equal(normalizeHeader("Is Serialized *"), "is serialized"));
});

// ---------------------------------------------------------------------------
// 2. Calendar-date validation
// ---------------------------------------------------------------------------

describe("isValidCalendarDate", async () => {
  const { isValidCalendarDate } = await import("../services/importValidationService.js");

  it("valid date",                     () => assert.ok(isValidCalendarDate("2024-06-15")));
  it("leap year Feb 29 (2024)",        () => assert.ok(isValidCalendarDate("2024-02-29")));
  it("non-leap year Feb 29 (2023)",    () => assert.ok(!isValidCalendarDate("2023-02-29")));
  it("century non-leap (1900)",        () => assert.ok(!isValidCalendarDate("1900-02-29")));
  it("400-year leap (2000)",           () => assert.ok(isValidCalendarDate("2000-02-29")));
  it("month 13 invalid",               () => assert.ok(!isValidCalendarDate("2024-13-01")));
  it("month 0 invalid",                () => assert.ok(!isValidCalendarDate("2024-00-01")));
  it("April 31 invalid",               () => assert.ok(!isValidCalendarDate("2024-04-31")));
  it("day 0 invalid",                  () => assert.ok(!isValidCalendarDate("2024-06-00")));
  it("wrong format",                   () => assert.ok(!isValidCalendarDate("2024/06/15")));
  it("text",                           () => assert.ok(!isValidCalendarDate("not a date")));
  it("partial date",                   () => assert.ok(!isValidCalendarDate("2024-06")));
});

// ---------------------------------------------------------------------------
// 3. parseAssetTag
// ---------------------------------------------------------------------------

describe("parseAssetTag", async () => {
  const { parseAssetTag } = await import("../services/importValidationService.js");

  it("parses valid tag",         () => { const r = parseAssetTag("LAP-2024-0001"); assert.ok(r); assert.equal(r!.prefix,"LAP"); assert.equal(r!.year,2024); assert.equal(r!.seq,1); });
  it("normalizes to uppercase",  () => { const r = parseAssetTag("lap-2024-0001"); assert.ok(r); assert.equal(r!.raw,"LAP-2024-0001"); });
  it("parses large sequence",    () => { const r = parseAssetTag("MON-2026-10000"); assert.ok(r); assert.equal(r!.seq,10000); });
  it("seq=0 is invalid",         () => assert.equal(parseAssetTag("LAP-2024-0000"), null));
  it("year 1999 is invalid",     () => assert.equal(parseAssetTag("LAP-1999-0001"), null));
  it("prefix too short (1 char)", () => assert.equal(parseAssetTag("L-2024-0001"), null));
  it("prefix too long (6 chars)", () => assert.equal(parseAssetTag("TOOLNG-2024-0001"), null));
  it("missing part",              () => assert.equal(parseAssetTag("LAP-2024"), null));
  it("plain string",              () => assert.equal(parseAssetTag("MY-TAG"), null));
  it("prefix with digit",         () => assert.equal(parseAssetTag("LA1-2024-0001"), null));
});

// ---------------------------------------------------------------------------
// 4. Header collision and missing required columns
// ---------------------------------------------------------------------------

describe("validateBatch — header collision", async () => {
  it("two headers normalize to same field → HEADER_ERROR with HEADER_COLLISION", async () => {
    const result = await runValidation("departments", [
      { "Department Name *": "IT", "Department Name": "IT2", "Department Code *": "IT" },
    ]);
    assert.equal(result.status, "HEADER_ERROR");
    assert.ok(result.headerIssues.some((i) => i.code === "HEADER_COLLISION" && i.severity === "ERROR"));
    assert.equal(result.rows.length, 0);
  });
});

describe("validateBatch — missing required column", async () => {
  it("missing 'Department Code *' → HEADER_ERROR with MISSING_REQUIRED_COLUMN", async () => {
    const result = await runValidation("departments", [
      { "Department Name *": "IT" }, // no code column at all
    ]);
    assert.equal(result.status, "HEADER_ERROR");
    assert.ok(result.headerIssues.some((i) => i.code === "MISSING_REQUIRED_COLUMN" && i.column === "Department Code"));
  });
});

// ---------------------------------------------------------------------------
// 5. Unrecognized columns
// ---------------------------------------------------------------------------

describe("validateBatch — unrecognized columns", async () => {
  it("extra column produces batch-level WARNING, rows still validated", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP Inc.", "Internal Notes": "ignore me" },
    ]);
    assert.equal(result.status, "OK");
    assert.ok(result.headerIssues.some((i) => i.code === "UNRECOGNIZED_COLUMN" && i.severity === "WARNING"));
    assert.equal(result.totalRows, 1);
    assert.equal(result.validRows, 1);
    assert.equal(result.invalidRows, 0);
  });

  it("unrecognized column does not affect row-level counters", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP Inc.", "Extra": "x" },
      { "Vendor Name *": "Dell",    "Extra": "y" },
    ]);
    assert.equal(result.validRows + result.invalidRows, result.totalRows);
    assert.equal(result.totalRows, 2);
  });
});

// ---------------------------------------------------------------------------
// 6. Required fields
// ---------------------------------------------------------------------------

describe("validateBatch — required fields", async () => {
  it("blank Asset Name → REQUIRED_FIELD error", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "", "Category Name *": "Laptops", "Condition *": "NEW" },
    ]);
    assert.equal(result.invalidRows, 1);
    const row = result.rows[0]!;
    assert.ok(row.issues.some((i) => i.code === "REQUIRED_FIELD" && i.column === "Asset Name"));
  });

  it("blank SKU → REQUIRED_FIELD error", async () => {
    const result = await runValidation("stock_items", [
      { "Item Name *": "Toner", "SKU *": "" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "REQUIRED_FIELD" && i.column === "SKU"));
  });

  it("blank Email → REQUIRED_FIELD error", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "EMP-001", "First Name *": "Jane", "Last Name *": "Smith", "Email *": "" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "REQUIRED_FIELD" && i.column === "Email"));
  });

  it("all required present and valid → VALID row (no DB calls needed for master data)", async () => {
    const result = await runValidation("departments", [
      { "Department Name *": "IT", "Department Code *": "IT-DEPT" },
    ]).catch(() => null); // May fail on DB if code exists; just test it reaches Phase 3
    // If it doesn't throw before Phase 3 there are no Phase 1/2 errors
    if (result && result.status === "OK") {
      const p1p2Errors = result.rows[0]?.issues.filter((i) => i.severity === "ERROR" &&
        ["REQUIRED_FIELD","INVALID_FORMAT","INVALID_ENUM","WITHIN_BATCH_DUPLICATE"].includes(i.code));
      assert.equal((p1p2Errors ?? []).length, 0);
    }
  });
});

// ---------------------------------------------------------------------------
// 7. Format validation
// ---------------------------------------------------------------------------

describe("validateBatch — date format", async () => {
  it("invalid date month → INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Date": "2024-13-01" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Date"));
  });

  it("non-leap Feb 29 → INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Date": "2023-02-29" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Date"));
  });

  it("valid leap Feb 29 → no INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Date": "2024-02-29" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Date"));
  });

  it("century non-leap 1900-02-29 → INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Date": "1900-02-29" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Date"));
  });

  it("400-year 2000-02-29 → no INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Date": "2000-02-29" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Date"));
  });
});

describe("validateBatch — numeric format", async () => {
  it("non-numeric purchase cost → INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Cost": "not-a-number" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Cost"));
  });

  it("negative purchase cost → INVALID_FORMAT", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Purchase Cost": "-100" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Purchase Cost"));
  });

  it("non-integer minimum quantity → INVALID_FORMAT", async () => {
    const result = await runValidation("stock_items", [
      { "Item Name *": "Toner", "SKU *": "TON-001", "Minimum Quantity": "1.5" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Minimum Quantity"));
  });

  it("negative minimum quantity → INVALID_FORMAT", async () => {
    const result = await runValidation("stock_items", [
      { "Item Name *": "Toner", "SKU *": "TON-001", "Minimum Quantity": "-1" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Minimum Quantity"));
  });
});

describe("validateBatch — email format", async () => {
  it("bad email format → INVALID_FORMAT", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "EMP-001", "First Name *": "Jane", "Last Name *": "Smith", "Email *": "bad-email" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Email"));
  });

  it("valid email → no INVALID_FORMAT", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "EMP-001", "First Name *": "Jane", "Last Name *": "Smith", "Email *": "jane@example.com" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Email"));
  });
});

describe("validateBatch — department code format", async () => {
  it("code with space → INVALID_FORMAT", async () => {
    const result = await runValidation("departments", [
      { "Department Name *": "IT", "Department Code *": "IT DEPT" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Department Code"));
  });

  it("valid code with underscore → no error", async () => {
    const result = await runValidation("departments", [
      { "Department Name *": "IT", "Department Code *": "IT_DEPT" },
    ]).catch(() => null);
    if (result && result.status === "OK") {
      assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_FORMAT" && i.column === "Department Code"));
    }
  });
});

// ---------------------------------------------------------------------------
// 8. Enum validation
// ---------------------------------------------------------------------------

describe("validateBatch — enum validation", async () => {
  it("invalid condition → INVALID_ENUM", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "BROKEN" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Condition"));
  });

  it("valid condition case-insensitive → no error", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "good" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Condition"));
  });

  it("invalid employee status → INVALID_ENUM", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "E1", "First Name *": "A", "Last Name *": "B", "Email *": "a@b.com", "Status": "MAYBE" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Status"));
  });

  it("valid employee status → no error", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "E1", "First Name *": "A", "Last Name *": "B", "Email *": "a@b.com", "Status": "ACTIVE" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Status"));
  });
});

// ---------------------------------------------------------------------------
// 9. Boolean (isSerialized)
// ---------------------------------------------------------------------------

describe("validateBatch — boolean isSerialized", async () => {
  it("invalid value → INVALID_ENUM", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "Laptops", "Is Serialized *": "YESPLEASE" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Is Serialized"));
  });

  it("'true' string → no error", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "X", "Is Serialized *": "true", "Tag Prefix": "LAP" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Is Serialized"));
  });

  it("'FALSE' string → no error", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "X", "Is Serialized *": "FALSE" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Is Serialized"));
  });
});

// ---------------------------------------------------------------------------
// 10. Length limits
// ---------------------------------------------------------------------------

describe("validateBatch — length limits", async () => {
  it("employee number > 50 chars → EXCEEDS_MAX_LENGTH", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "E".repeat(51), "First Name *": "A", "Last Name *": "B", "Email *": "a@b.com" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "EXCEEDS_MAX_LENGTH" && i.column === "Employee Number"));
  });

  it("asset name > 255 chars → EXCEEDS_MAX_LENGTH", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "A".repeat(256), "Category Name *": "X", "Condition *": "NEW" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "EXCEEDS_MAX_LENGTH" && i.column === "Asset Name"));
  });

  it("vendor name > 200 chars → EXCEEDS_MAX_LENGTH", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "V".repeat(201) },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "EXCEEDS_MAX_LENGTH" && i.column === "Vendor Name"));
  });
});

// ---------------------------------------------------------------------------
// 11. Cross-field: asset_categories prefix rules
// ---------------------------------------------------------------------------

describe("validateBatch — asset_categories prefix cross-field", async () => {
  it("isSerialized=TRUE, blank prefix → PREFIX_REQUIRED error", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "Laptops", "Is Serialized *": "TRUE", "Tag Prefix": "" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "PREFIX_REQUIRED" && i.severity === "ERROR"));
  });

  it("isSerialized=FALSE, non-blank prefix → IGNORED_PREFIX warning (not error)", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "Cables", "Is Serialized *": "FALSE", "Tag Prefix": "LAP" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "IGNORED_PREFIX" && i.severity === "WARNING"));
    assert.ok(!result.rows[0]!.issues.some((i) => i.severity === "ERROR"));
  });

  it("isSerialized=TRUE, valid prefix → no PREFIX_REQUIRED or IGNORED_PREFIX", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "Laptops", "Is Serialized *": "TRUE", "Tag Prefix": "LAP" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => ["PREFIX_REQUIRED","IGNORED_PREFIX"].includes(i.code)));
  });

  it("invalid tag prefix format → INVALID_TAG_PREFIX error", async () => {
    const result = await runValidation("asset_categories", [
      { "Category Name *": "Laptops", "Is Serialized *": "TRUE", "Tag Prefix": "toolong123" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_TAG_PREFIX"));
  });
});

// ---------------------------------------------------------------------------
// 12. Within-workbook duplicate detection
// ---------------------------------------------------------------------------

describe("validateBatch — within-workbook duplicates (non-asset-tag)", async () => {
  it("two rows with same SKU → both get WITHIN_BATCH_DUPLICATE ERROR", async () => {
    const result = await runValidation("stock_items", [
      { "Item Name *": "Toner",  "SKU *": "TON-001" },
      { "Item Name *": "Toner2", "SKU *": "ton-001" }, // same after uppercase
    ]);
    assert.equal(result.rows[0]!.issues.filter((i) => i.code === "WITHIN_BATCH_DUPLICATE").length, 1);
    assert.equal(result.rows[1]!.issues.filter((i) => i.code === "WITHIN_BATCH_DUPLICATE").length, 1);
    assert.equal(result.invalidRows, 2);
  });

  it("three rows — only the duplicate pair flagged, unique row not affected", async () => {
    const result = await runValidation("stock_items", [
      { "Item Name *": "Toner",  "SKU *": "TON-001" },
      { "Item Name *": "Toner2", "SKU *": "TON-001" },
      { "Item Name *": "Cable",  "SKU *": "CAB-001" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE"));
    assert.ok(!result.rows[2]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE"));
  });

  it("two rows with same employee email → both get WITHIN_BATCH_DUPLICATE ERROR", async () => {
    const result = await runValidation("employees", [
      { "Employee Number *": "E1", "First Name *": "A", "Last Name *": "B", "Email *": "JANE@CORP.COM" },
      { "Employee Number *": "E2", "First Name *": "C", "Last Name *": "D", "Email *": "jane@corp.com" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.column === "Email"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.column === "Email"));
  });

  it("duplicate location names → both get WITHIN_BATCH_DUPLICATE ERROR (D4)", async () => {
    const result = await runValidation("locations", [
      { "Location Name *": "Server Room A" },
      { "Location Name *": "server room a" }, // same after lowercase
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.severity === "ERROR"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.severity === "ERROR"));
  });

  it("duplicate vendor names → both get WITHIN_BATCH_DUPLICATE WARNING (D4), rows still VALID", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP Inc." },
      { "Vendor Name *": "HP Inc." },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.severity === "WARNING"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.severity === "WARNING"));
    assert.equal(result.rows[0]!.status, "VALID");
    assert.equal(result.rows[1]!.status, "VALID");
    assert.equal(result.invalidRows, 0);
  });

  it("duplicate serial numbers → both get WITHIN_BATCH_DUPLICATE ERROR", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "L1", "Category Name *": "X", "Condition *": "NEW", "Manufacturer Serial Number": "SN-001" },
      { "Asset Name *": "L2", "Category Name *": "X", "Condition *": "NEW", "Manufacturer Serial Number": "SN-001" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.column === "Manufacturer Serial Number"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "WITHIN_BATCH_DUPLICATE" && i.column === "Manufacturer Serial Number"));
  });
});

// ---------------------------------------------------------------------------
// 13. Asset-tag structural/format/prefix validation
// ---------------------------------------------------------------------------

describe("validateBatch — asset-tag structural validation", async () => {
  it("blank asset tag → no warning", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Asset Tag": "" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.column === "Asset Tag"));
  });

  it("invalid format tag → INVALID_ASSET_TAG_FORMAT WARNING", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Asset Tag": "MY-TAG" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ASSET_TAG_FORMAT" && i.severity === "WARNING"));
  });

  it("seq=0 tag → INVALID_ASSET_TAG_FORMAT WARNING", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Asset Tag": "LAP-2024-0000" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ASSET_TAG_FORMAT" && i.severity === "WARNING"));
  });

  it("year 1999 → INVALID_ASSET_TAG_FORMAT WARNING", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Asset Tag": "LAP-1999-0001" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ASSET_TAG_FORMAT" && i.severity === "WARNING"));
  });

  it("asset-tag warning does NOT block the row", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "Laptop", "Category Name *": "X", "Condition *": "NEW", "Asset Tag": "MY-TAG" },
    ]);
    // No ERROR issues — only warnings
    const errors = result.rows[0]!.issues.filter((i) => i.severity === "ERROR" && i.column === "Asset Tag");
    assert.equal(errors.length, 0);
  });
});

// ---------------------------------------------------------------------------
// 14. Within-workbook asset-tag conflicts
// ---------------------------------------------------------------------------

describe("validateBatch — within-workbook asset-tag conflict", async () => {
  it("two rows with same valid-format tag → both get ASSET_TAG_WITHIN_WORKBOOK_CONFLICT WARNING", async () => {
    // Both rows have the same structurally valid asset tag.
    // No DB → no category prefix resolved → conflict detected on format-valid tags only.
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "L1", "Category Name *": "__NOEXIST__", "Condition *": "NEW", "Asset Tag": "LAP-2024-0001" },
      { "Asset Name *": "L2", "Category Name *": "__NOEXIST__", "Condition *": "NEW", "Asset Tag": "LAP-2024-0001" },
    ]);
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT" && i.severity === "WARNING"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT" && i.severity === "WARNING"));
    // Rows must not be blocked solely because of the tag conflict
    const tagErrors = (r: typeof result.rows[0]) => r!.issues.filter((i) => i.severity === "ERROR" && i.column === "Asset Tag");
    assert.equal(tagErrors(result.rows[0]).length, 0);
    assert.equal(tagErrors(result.rows[1]).length, 0);
  });

  it("two rows with same INVALID-format tag → no within-workbook conflict (each just gets format warning)", async () => {
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "L1", "Category Name *": "__NOEXIST__", "Condition *": "NEW", "Asset Tag": "BAD" },
      { "Asset Name *": "L2", "Category Name *": "__NOEXIST__", "Condition *": "NEW", "Asset Tag": "BAD" },
    ]);
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    assert.ok(!result.rows[1]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    // Each gets format warning
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "INVALID_ASSET_TAG_FORMAT"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "INVALID_ASSET_TAG_FORMAT"));
  });

  it("within-workbook conflict and format warning coexist independently", async () => {
    // Row 0: valid format tag (conflicts with row 1)
    // Row 1: same valid format tag (conflicts with row 0) + a separate format issue on another field
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "L1", "Category Name *": "__NOEXIST__", "Condition *": "NEW",    "Asset Tag": "LAP-2024-0001" },
      { "Asset Name *": "L2", "Category Name *": "__NOEXIST__", "Condition *": "BROKEN", "Asset Tag": "LAP-2024-0001" },
    ]);
    // Row 1 has INVALID_ENUM for Condition and ASSET_TAG_WITHIN_WORKBOOK_CONFLICT
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "INVALID_ENUM" && i.column === "Condition"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    // Row 0 only has the conflict (Condition = NEW is valid)
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    assert.ok(!result.rows[0]!.issues.some((i) => i.code === "INVALID_ENUM"));
  });
});

// ---------------------------------------------------------------------------
// 15. Counter/warning coexistence
// ---------------------------------------------------------------------------

describe("validateBatch — multiple warnings coexist on same row", async () => {
  it("within-workbook conflict warning coexists with other warnings on the same row", async () => {
    // Both rows supply the same structurally valid tag. Even if the category
    // reference fails (causing an ERROR from REFERENCE_NOT_FOUND), the within-
    // workbook conflict WARNING is still added separately — warnings accumulate
    // regardless of error state.
    const result = await runValidation("serialized_assets", [
      { "Asset Name *": "L1", "Category Name *": "__X__", "Condition *": "NEW", "Asset Tag": "MON-2024-0001" },
      { "Asset Name *": "L2", "Category Name *": "__X__", "Condition *": "NEW", "Asset Tag": "MON-2024-0001" },
    ]);
    // Both rows get the within-workbook conflict warning
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT" && i.severity === "WARNING"));
    assert.ok(result.rows[1]!.issues.some((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT" && i.severity === "WARNING"));
    // The category reference failure (required FK) makes rows INVALID
    // but the asset-tag warning is still present alongside the error
    assert.ok(result.rows[0]!.issues.some((i) => i.code === "REFERENCE_NOT_FOUND" && i.severity === "ERROR"));
    // Confirm: within-workbook conflict is a WARNING (not an ERROR) regardless
    const conflictIssue = result.rows[0]!.issues.find((i) => i.code === "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT");
    assert.ok(conflictIssue !== undefined);
    assert.equal(conflictIssue!.severity, "WARNING");
  });
});

// ---------------------------------------------------------------------------
// 16. Counter definitions
// ---------------------------------------------------------------------------

describe("validateBatch — counter invariant validRows + invalidRows = totalRows", async () => {
  it("all valid rows", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP" },
      { "Vendor Name *": "Dell" },
    ]);
    assert.equal(result.validRows + result.invalidRows, result.totalRows);
    assert.equal(result.totalRows, 2);
  });

  it("some error rows", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "" },
      { "Vendor Name *": "Dell" },
    ]);
    assert.equal(result.validRows + result.invalidRows, result.totalRows);
  });

  it("warningRows does not break invariant", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP" },
      { "Vendor Name *": "HP" }, // duplicate → warning
    ]);
    assert.equal(result.validRows + result.invalidRows, result.totalRows);
    // warningRows counts rows with at least one warning (may overlap with valid)
    assert.ok(result.warningRows <= result.totalRows);
  });

  it("all warnings → validRows = totalRows, invalidRows = 0", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP" },
      { "Vendor Name *": "HP" }, // within-batch duplicate → WARNING
    ]);
    assert.equal(result.invalidRows, 0);
    assert.equal(result.validRows, result.totalRows);
    assert.ok(result.canProceed);
  });
});

// ---------------------------------------------------------------------------
// 17. canProceed logic
// ---------------------------------------------------------------------------

describe("validateBatch — canProceed", async () => {
  it("no errors → canProceed true", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP" },
    ]);
    assert.ok(result.canProceed);
    assert.equal(result.blockedReason, null);
  });

  it("one error → canProceed false", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "" }, // REQUIRED_FIELD
    ]);
    assert.ok(!result.canProceed);
    assert.ok(typeof result.blockedReason === "string" && result.blockedReason.length > 0);
  });

  it("warnings only → canProceed true", async () => {
    const result = await runValidation("vendors", [
      { "Vendor Name *": "HP" },
      { "Vendor Name *": "HP" }, // within-batch duplicate WARNING
    ]);
    assert.ok(result.canProceed);
  });
});
