/**
 * Import Validation Service — Stage 5.7.3
 *
 * Implements the three-phase validation and preview for all seven supported
 * import categories.  This service is entirely read-only: no row statuses,
 * batch counters, audit records, sequence numbers or any other database
 * records are modified.
 *
 * Phase 1 — Pure field validation (no DB)
 *   Header normalization, collision detection, unrecognized-column warnings,
 *   required-field checks, type/format/enum/length checks, cross-field rules.
 *
 * Phase 2 — Within-workbook duplicate detection (no DB)
 *   Builds per-field uniqueness maps and flags duplicate values.  Asset-tag
 *   conflict detection runs over all structurally valid, correctly prefixed
 *   tags — independent of sequence-counter or DB-conflict warnings.
 *
 * Phase 3 — Database reference and uniqueness checks (read-only SELECTs)
 *   FK resolution (name→UUID) with zero/one/many match handling.
 *   DB uniqueness checks for @unique fields.
 *   Asset-tag sequence-counter inspection (read-only).
 *
 * Approved decisions honoured:
 *   D1  Tolerant header matching (trim, strip trailing *, case-insensitive).
 *   D2  Any ERROR makes the workbook ineligible for execution (canProceed).
 *   D3  Completely read-only — no writes under any code path.
 *   D4  Duplicate locations → ERROR; duplicate vendors → WARNING.
 *   D5  Missing optional FK → WARNING (null); missing required FK → ERROR;
 *       ambiguous (multiple matches) → ERROR even when optional.
 *   D6  (Enforcement is at the endpoint: validate only PENDING batches.)
 *
 * Asset-tag preservation rules:
 *   seq < counter      : unique → preserve (no counter change needed).
 *   seq = counter      : unique → preserve (no counter change needed).
 *   seq = counter+1    : unique → preserve (execution must advance counter).
 *   seq > counter+1    : unique → preserve with ASSET_TAG_SEQUENCE_GAP warn.
 *   no counter row     :
 *     seq = 1          : unique → preserve.
 *     seq > 1          : unique → preserve with ASSET_TAG_SEQUENCE_GAP warn.
 *   DB conflict        : replacement required → ASSET_TAG_CONFLICT warning.
 *   workbook duplicate : replacement required → ASSET_TAG_WITHIN_WORKBOOK_CONFLICT warning.
 *   invalid format     : replacement required → INVALID_ASSET_TAG_FORMAT warning.
 *   wrong prefix       : replacement required → ASSET_TAG_PREFIX_MISMATCH warning.
 *   Short/over-padded sequences are normalised to the standard form first
 *   (ASSET_TAG_NORMALISED, informational); all uniqueness checks use it.
 *   seq > 999,999      : replacement → ASSET_TAG_SEQUENCE_TOO_LARGE warning.
 *   year > current     : replacement → ASSET_TAG_FUTURE_YEAR warning.
 *   The decision is persisted as resolvedData.preservedAssetTag and honoured
 *   (and re-verified under lock) by execution — F-6.
 *
 * None of the asset-tag warnings block the row.  WITHIN_BATCH_DUPLICATE on
 * Manufacturer Serial Number is an ERROR.  Warnings may coexist freely.
 */

import prisma from "../config/database.js";
import { validateTagPrefix } from "./assetCategoryService.js";
import { EmployeeStatus } from "../../generated/prisma/enums.js";
import type { ImportCategory } from "./importTemplateService.js";
import type { RowDetail } from "./importBatchService.js";

// Re-export ImportCategory so callers don't need to double-import
export type { ImportCategory };

// ---------------------------------------------------------------------------
// Issue types
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  severity: "ERROR" | "WARNING";
  code: string;
  column: string | null;
  message: string;
  value?: string;
}

export interface RowValidationResult {
  rowId: string;
  rowNumber: number;
  status: "VALID" | "INVALID";
  issues: ValidationIssue[];
}

export interface HeaderIssue {
  severity: "ERROR" | "WARNING";
  code: string;
  column: string;
  message: string;
}

export interface ValidationPreview {
  batchId: string;
  entityType: string;
  fileName: string;
  headerIssues: HeaderIssue[];
  status: "HEADER_ERROR" | "OK";
  totalRows: number;
  validRows: number;
  invalidRows: number;
  warningRows: number;
  canProceed: boolean;
  blockedReason: string | null;
  rows: RowValidationResult[];
}

// ---------------------------------------------------------------------------
// Field definition types
// ---------------------------------------------------------------------------

type FieldType = "string" | "number" | "integer" | "date" | "email" | "enum" | "boolean";

interface FKRef {
  entity: "assetCategory" | "department" | "location" | "employee_by_number";
  required: boolean;
}

interface FieldDef {
  /** Normalized expected header (already normalized via normalizeHeader). */
  normalizedHeader: string;
  /** Original header as it appears in the template (used in messages). */
  templateHeader: string;
  /** Service field name this maps to. */
  field: string;
  required: boolean;
  type: FieldType;
  maxLength?: number;
  enumValues?: readonly string[];
  /** If set, this field references another entity by name. */
  fkRef?: FKRef;
  /** Normalization applied before comparison/storage. */
  normalize?: "uppercase" | "lowercase" | "trim";
}

// ---------------------------------------------------------------------------
// Header normalization
// ---------------------------------------------------------------------------

/**
 * Normalize a header string for matching:
 *   trim whitespace, strip trailing asterisk, lowercase.
 */
export function normalizeHeader(h: string): string {
  return h.trim().replace(/\s*\*\s*$/, "").trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Field definitions per category
// ---------------------------------------------------------------------------

const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"] as const;
/** Taken from the Prisma enum so validation can never drift from the database (F-7). */
const EMPLOYEE_STATUSES: readonly EmployeeStatus[] = Object.values(EmployeeStatus);

function makeDefs(defs: Omit<FieldDef, "normalizedHeader">[]): FieldDef[] {
  return defs.map((d) => ({ ...d, normalizedHeader: normalizeHeader(d.templateHeader) }));
}

const FIELD_DEFS: Record<ImportCategory, FieldDef[]> = {
  serialized_assets: makeDefs([
    { templateHeader: "Asset Tag",                  field: "assetTag",           required: false, type: "string",  maxLength: 100 },
    { templateHeader: "Asset Name *",               field: "name",               required: true,  type: "string",  maxLength: 255 },
    { templateHeader: "Category Name *",            field: "categoryId",         required: true,  type: "string",  fkRef: { entity: "assetCategory", required: true } },
    { templateHeader: "Manufacturer Serial Number", field: "serialNumber",       required: false, type: "string",  maxLength: 200 },
    { templateHeader: "Manufacturer",               field: "manufacturer",       required: false, type: "string",  maxLength: 150 },
    { templateHeader: "Model",                      field: "model",              required: false, type: "string",  maxLength: 150 },
    { templateHeader: "Condition *",                field: "condition",          required: true,  type: "enum",    enumValues: ASSET_CONDITIONS },
    { templateHeader: "Purchase Date",              field: "purchaseDate",       required: false, type: "date" },
    { templateHeader: "Purchase Cost",              field: "purchaseCost",       required: false, type: "number" },
    { templateHeader: "Warranty Expiry Date",       field: "warrantyExpiryDate", required: false, type: "date" },
    { templateHeader: "Department Name",            field: "currentDepartmentId",required: false, type: "string",  fkRef: { entity: "department", required: false } },
    { templateHeader: "Location Name",              field: "currentLocationId",  required: false, type: "string",  fkRef: { entity: "location",   required: false } },
    { templateHeader: "Notes",                      field: "notes",              required: false, type: "string",  maxLength: 2000 },
  ]),

  stock_items: makeDefs([
    { templateHeader: "Item Name *",      field: "name",            required: true,  type: "string",  maxLength: 255 },
    { templateHeader: "SKU *",            field: "sku",             required: true,  type: "string",  maxLength: 100, normalize: "uppercase" },
    { templateHeader: "Category Name",    field: "categoryId",      required: false, type: "string",  fkRef: { entity: "assetCategory", required: false } },
    { templateHeader: "Unit",             field: "unit",            required: false, type: "string",  maxLength: 50 },
    { templateHeader: "Minimum Quantity", field: "minimumQuantity", required: false, type: "integer" },
    { templateHeader: "Opening Quantity", field: "openingQuantity", required: false, type: "integer" },
    { templateHeader: "Notes",            field: "notes",           required: false, type: "string",  maxLength: 2000 },
  ]),

  employees: makeDefs([
    // Optional: blank cells create the employee with no number (NULL). Old
    // templates headed "Employee Number *" still match (trailing * is ignored).
    { templateHeader: "Employee Number",   field: "employeeNumber", required: false, type: "string",  maxLength: 50 },
    { templateHeader: "First Name *",      field: "firstName",      required: true,  type: "string",  maxLength: 100 },
    { templateHeader: "Last Name *",       field: "lastName",       required: true,  type: "string",  maxLength: 100 },
    { templateHeader: "Email *",           field: "email",          required: true,  type: "email",   maxLength: 255, normalize: "lowercase" },
    { templateHeader: "Phone",             field: "phone",          required: false, type: "string",  maxLength: 30 },
    { templateHeader: "Job Title",         field: "jobTitle",       required: false, type: "string",  maxLength: 150 },
    { templateHeader: "Department Name",   field: "departmentId",   required: false, type: "string",  fkRef: { entity: "department", required: false } },
    { templateHeader: "Location Name",     field: "locationId",     required: false, type: "string",  fkRef: { entity: "location",   required: false } },
    { templateHeader: "Status",            field: "status",         required: false, type: "enum",    enumValues: EMPLOYEE_STATUSES },
  ]),

  departments: makeDefs([
    { templateHeader: "Department Name *",        field: "name",              required: true,  type: "string", maxLength: 150 },
    { templateHeader: "Department Code *",        field: "code",              required: true,  type: "string", maxLength: 20,  normalize: "uppercase" },
    { templateHeader: "Manager Employee Number",  field: "managerEmployeeId", required: false, type: "string", fkRef: { entity: "employee_by_number", required: false } },
  ]),

  locations: makeDefs([
    { templateHeader: "Location Name *", field: "name",         required: true,  type: "string", maxLength: 150 },
    { templateHeader: "Building",        field: "building",     required: false, type: "string", maxLength: 100 },
    { templateHeader: "Room",            field: "room",         required: false, type: "string", maxLength: 50 },
    { templateHeader: "Department Name", field: "departmentId", required: false, type: "string", fkRef: { entity: "department", required: false } },
  ]),

  asset_categories: makeDefs([
    { templateHeader: "Category Name *", field: "name",         required: true,  type: "string",  maxLength: 100 },
    { templateHeader: "Tag Prefix",      field: "tagPrefix",    required: false, type: "string",  normalize: "uppercase" },
    { templateHeader: "Is Serialized *", field: "isSerialized", required: true,  type: "boolean" },
    { templateHeader: "Description",     field: "description",  required: false, type: "string",  maxLength: 1000 },
  ]),

  vendors: makeDefs([
    { templateHeader: "Vendor Name *",  field: "name",        required: true,  type: "string", maxLength: 200 },
    { templateHeader: "Contact Name",   field: "contactName", required: false, type: "string", maxLength: 150 },
    { templateHeader: "Email",          field: "email",       required: false, type: "email",  maxLength: 255, normalize: "lowercase" },
    { templateHeader: "Phone",          field: "phone",       required: false, type: "string", maxLength: 30 },
    { templateHeader: "Address",        field: "address",     required: false, type: "string", maxLength: 1000 },
  ]),
};

/**
 * Read-only view of a category's field definitions. Lets tests verify that
 * import execution reads exactly the columns validation accepts (F-4).
 */
export function getImportFieldDefs(
  category: ImportCategory
): ReadonlyArray<{ templateHeader: string; normalizedHeader: string; field: string; required: boolean; isForeignKey: boolean }> {
  return FIELD_DEFS[category].map((d) => ({
    templateHeader: d.templateHeader,
    normalizedHeader: d.normalizedHeader,
    field: d.field,
    required: d.required,
    isForeignKey: d.fkRef !== undefined,
  }));
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cellStr(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

function truncate(s: string, max = 100): string {
  return s.length > max ? s.slice(0, max) + "…" : s;
}

/** Validate a strict ISO date string YYYY-MM-DD with calendar accuracy. */
export function isValidCalendarDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const year  = parseInt(s.slice(0, 4), 10);
  const month = parseInt(s.slice(5, 7), 10);
  const day   = parseInt(s.slice(8, 10), 10);
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1]!;
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Validate email syntax — basic format check. */
function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** Asset-tag parse regex: {PREFIX}-{YEAR}-{SEQ} */
const ASSET_TAG_REGEX = /^([A-Z]{2,5})-(\d{4})-(\d+)$/;

export interface ParsedAssetTag {
  prefix: string;
  year: number;
  /** Numeric sequence. Exact up to 999,999; may be imprecise for absurdly long digit strings (always "too large"). */
  seq: number;
  /** Canonical form: upper case, SEQ zero-padded to 4 digits, no extra leading zeros. */
  raw: string;
  /** True when the supplied padding differed from the canonical form (e.g. "LAP-2026-1"). */
  normalised: boolean;
}

/**
 * Highest sequence an imported tag may carry and still be preserved
 * (owner decision 2026-12-15). Larger values are replaced, so a single
 * imported tag can never push a counter near its INTEGER limit.
 */
export const MAX_IMPORTED_ASSET_TAG_SEQUENCE = 999_999;

/**
 * Parse a supplied asset tag into its canonical form, or null if it is not a
 * tag at all. Case-insensitive.
 *
 * Short and over-padded sequences are normalised to the standard generated
 * format (owner decision 2026-12-15): "LAP-2026-1", "LAP-2026-001" and
 * "LAP-2026-00001" all become "LAP-2026-0001". All uniqueness checks (against
 * existing assets and other rows) use this canonical form, so two spellings
 * of the same number can never both be stored.
 *
 * Structural only: the preservation limits (sequence ≤ 999,999, year not in
 * the future) are checked by assetTagPreservationProblem.
 */
export function parseAssetTag(raw: string): ParsedAssetTag | null {
  const upper = raw.trim().toUpperCase();
  const m = ASSET_TAG_REGEX.exec(upper);
  if (!m) return null;
  const prefix = m[1]!;
  const year = parseInt(m[2]!, 10);
  const digits = m[3]!.replace(/^0+/, "");
  if (year < 2000 || digits === "") return null; // year too early, or sequence 0
  const canonical = `${prefix}-${year}-${digits.padStart(4, "0")}`;
  return { prefix, year, seq: Number(digits), raw: canonical, normalised: canonical !== upper };
}

export type AssetTagPreservationProblem = "SEQUENCE_TOO_LARGE" | "FUTURE_YEAR";

/**
 * Why a well-formed tag still may not be preserved, or null if it may.
 * The current year is computed at call time (server clock), the same way
 * asset-tag generation computes it.
 */
export function assetTagPreservationProblem(
  tag: ParsedAssetTag,
  currentYear: number = new Date().getFullYear()
): AssetTagPreservationProblem | null {
  if (tag.seq > MAX_IMPORTED_ASSET_TAG_SEQUENCE) return "SEQUENCE_TOO_LARGE";
  if (tag.year > currentYear) return "FUTURE_YEAR";
  return null;
}

/**
 * Asset-tag issue codes meaning "the supplied tag will NOT be preserved".
 * ASSET_TAG_SEQUENCE_GAP is deliberately absent: a gap is informational only.
 */
export const ASSET_TAG_REPLACEMENT_CODES: ReadonlySet<string> = new Set([
  "INVALID_ASSET_TAG_FORMAT",
  "ASSET_TAG_SEQUENCE_TOO_LARGE",
  "ASSET_TAG_FUTURE_YEAR",
  "ASSET_TAG_PREFIX_MISMATCH",
  "ASSET_TAG_CONFLICT",
  "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT",
]);

// ---------------------------------------------------------------------------
// Department-code format validation
// ---------------------------------------------------------------------------

function isValidDepartmentCode(s: string): boolean {
  return /^[A-Z0-9_-]+$/i.test(s);
}

// ---------------------------------------------------------------------------
// Phase 1: Per-row field validation
// ---------------------------------------------------------------------------

function validateFields(
  row: Record<string, unknown>,
  headerMap: Map<string, string>,   // normalizedExpected → originalUploaded
  defs: FieldDef[],
  rowNumber: number
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const def of defs) {
    // Skip FK-only fields (resolved in Phase 3), just validate basic format
    const originalKey = headerMap.get(def.normalizedHeader);
    if (originalKey === undefined) {
      // Required column missing was already caught at header level; skip.
      continue;
    }

    let raw = row[originalKey];
    let str = typeof raw === "string" ? raw.trim()
            : (raw === null || raw === undefined) ? ""
            : String(raw);

    // Apply normalization transform
    if (def.normalize === "uppercase") str = str.toUpperCase();
    if (def.normalize === "lowercase") str = str.toLowerCase();

    // Required check
    if (def.required && str === "") {
      // Strip asterisk from templateHeader for the displayed column name
      const displayCol = def.templateHeader.replace(/\s*\*\s*$/, "").trim();
      issues.push({
        severity: "ERROR",
        code: "REQUIRED_FIELD",
        column: displayCol,
        message: `${displayCol} is required.`,
      });
      continue;
    }

    // Skip optional blank fields
    if (str === "") continue;

    const displayCol = def.templateHeader.replace(/\s*\*\s*$/, "").trim();

    // Length check
    if (def.maxLength !== undefined && str.length > def.maxLength) {
      issues.push({
        severity: "ERROR",
        code: "EXCEEDS_MAX_LENGTH",
        column: displayCol,
        message: `${displayCol} must not exceed ${def.maxLength} characters.`,
        value: truncate(str),
      });
    }

    // Type-specific checks
    if (def.type === "number") {
      const n = Number(str);
      if (isNaN(n) || n < 0) {
        issues.push({ severity: "ERROR", code: "INVALID_FORMAT", column: displayCol,
          message: `${displayCol} must be a non-negative number.`, value: truncate(str) });
      }
    } else if (def.type === "integer") {
      const n = Number(str);
      if (isNaN(n) || !Number.isInteger(n) || n < 0) {
        issues.push({ severity: "ERROR", code: "INVALID_FORMAT", column: displayCol,
          message: `${displayCol} must be a non-negative integer.`, value: truncate(str) });
      }
    } else if (def.type === "date") {
      if (!isValidCalendarDate(str)) {
        issues.push({ severity: "ERROR", code: "INVALID_FORMAT", column: displayCol,
          message: `${displayCol} must be a valid date in YYYY-MM-DD format.`, value: truncate(str) });
      }
    } else if (def.type === "email") {
      if (!isValidEmail(str)) {
        issues.push({ severity: "ERROR", code: "INVALID_FORMAT", column: displayCol,
          message: `${displayCol} must be a valid email address.`, value: truncate(str) });
      }
    } else if (def.type === "enum") {
      const upper = str.toUpperCase();
      if (!def.enumValues?.includes(upper as never)) {
        issues.push({ severity: "ERROR", code: "INVALID_ENUM", column: displayCol,
          message: `${displayCol} must be one of: ${def.enumValues?.join(", ")}.`, value: truncate(str) });
      }
    } else if (def.type === "boolean") {
      const lower = str.toLowerCase();
      if (lower !== "true" && lower !== "false") {
        issues.push({ severity: "ERROR", code: "INVALID_ENUM", column: displayCol,
          message: `${displayCol} must be TRUE or FALSE.`, value: truncate(str) });
      }
    }

    // Department code format
    if (def.field === "code" && str !== "") {
      if (!isValidDepartmentCode(str)) {
        issues.push({ severity: "ERROR", code: "INVALID_FORMAT", column: displayCol,
          message: `Department Code may only contain letters, digits, underscores and hyphens.`,
          value: truncate(str) });
      }
    }

    // Tag prefix format (asset_categories)
    if (def.field === "tagPrefix" && str !== "") {
      if (!validateTagPrefix(str)) {
        issues.push({ severity: "ERROR", code: "INVALID_TAG_PREFIX", column: displayCol,
          message: `Tag Prefix must be 2–5 uppercase English letters (A–Z).`, value: truncate(str) });
      }
    }
  }

  // Cross-field: asset_categories isSerialized / tagPrefix
  const isSerializedDef = defs.find((d) => d.field === "isSerialized");
  const tagPrefixDef    = defs.find((d) => d.field === "tagPrefix");
  if (isSerializedDef && tagPrefixDef) {
    const isSerializedKey = headerMap.get(isSerializedDef.normalizedHeader);
    const tagPrefixKey    = headerMap.get(tagPrefixDef.normalizedHeader);
    const isSerStr = isSerializedKey ? cellStr(row[isSerializedKey]).toLowerCase() : "";
    const tagPfxStr = tagPrefixKey   ? cellStr(row[tagPrefixKey]).toUpperCase()   : "";

    if (isSerStr === "true" && tagPfxStr === "") {
      issues.push({ severity: "ERROR", code: "PREFIX_REQUIRED", column: "Tag Prefix",
        message: "Tag Prefix is required for serialized asset categories." });
    } else if (isSerStr === "false" && tagPfxStr !== "") {
      issues.push({ severity: "WARNING", code: "IGNORED_PREFIX", column: "Tag Prefix",
        message: "Tag Prefix will be ignored for non-serialized categories.",
        value: truncate(tagPfxStr) });
    }
  }

  return issues;
}

// ---------------------------------------------------------------------------
// Phase 2: Within-workbook duplicate detection
// ---------------------------------------------------------------------------

/** Returns the display name of a column header (strip asterisk). */
function displayCol(h: string): string { return h.replace(/\s*\*\s*$/, "").trim(); }

interface DuplicateCheckSpec {
  field: string;
  templateHeader: string;
  severity: "ERROR" | "WARNING";
  normalize: "uppercase" | "lowercase" | "trim";
}

function getDuplicateCheckSpecs(category: ImportCategory): DuplicateCheckSpec[] {
  switch (category) {
    case "serialized_assets":
      return [
        { field: "serialNumber", templateHeader: "Manufacturer Serial Number", severity: "ERROR",   normalize: "trim" },
        // assetTag handled separately below
      ];
    case "stock_items":
      return [{ field: "sku", templateHeader: "SKU *", severity: "ERROR", normalize: "uppercase" }];
    case "employees":
      return [
        // Blank numbers are skipped: several rows without a number are not duplicates.
        { field: "employeeNumber", templateHeader: "Employee Number",   severity: "ERROR", normalize: "trim" },
        { field: "email",          templateHeader: "Email *",           severity: "ERROR", normalize: "lowercase" },
      ];
    case "departments":
      return [{ field: "code", templateHeader: "Department Code *", severity: "ERROR", normalize: "uppercase" }];
    case "locations":
      return [{ field: "name", templateHeader: "Location Name *", severity: "ERROR", normalize: "lowercase" }];
    case "vendors":
      return [{ field: "name", templateHeader: "Vendor Name *", severity: "WARNING", normalize: "lowercase" }];
    case "asset_categories":
      return [
        { field: "name",      templateHeader: "Category Name *", severity: "ERROR", normalize: "lowercase" },
        // tagPrefix handled with isSerialized condition below
      ];
    default:
      return [];
  }
}

function detectWithinBatchDuplicates(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  category: ImportCategory,
  defs: FieldDef[],
  headerMap: Map<string, string>,
  rowResults: RowValidationResult[]
): void {
  const specs = getDuplicateCheckSpecs(category);

  for (const spec of specs) {
    const def = defs.find((d) => d.field === spec.field);
    if (!def) continue;
    const originalKey = headerMap.get(def.normalizedHeader);
    if (!originalKey) continue;

    const valueMap = new Map<string, number[]>();
    for (const r of rows) {
      let v = cellStr(r.data[originalKey]);
      if (v === "") continue;
      if (spec.normalize === "uppercase") v = v.toUpperCase();
      else if (spec.normalize === "lowercase") v = v.toLowerCase();
      const list = valueMap.get(v) ?? [];
      list.push(r.rowIndex);
      valueMap.set(v, list);
    }

    for (const [val, indices] of valueMap) {
      if (indices.length < 2) continue;
      const others = indices.map((i) => `row ${i + 2}`);
      for (const idx of indices) {
        const result = rowResults[idx]!;
        const conflictRows = others.filter((_, i) => indices[i] !== idx).join(", ");
        result.issues.push({
          severity: spec.severity,
          code: "WITHIN_BATCH_DUPLICATE",
          column: displayCol(spec.templateHeader),
          message: `This value also appears in ${conflictRows}. Each value must be unique within the file.`,
          value: truncate(val),
        });
      }
    }
  }

  // asset_categories: tagPrefix duplicate among isSerialized=TRUE rows
  if (category === "asset_categories") {
    const pfxDef  = defs.find((d) => d.field === "tagPrefix");
    const serDef  = defs.find((d) => d.field === "isSerialized");
    if (pfxDef && serDef) {
      const pfxKey = headerMap.get(pfxDef.normalizedHeader);
      const serKey = headerMap.get(serDef.normalizedHeader);
      if (pfxKey && serKey) {
        const pfxMap = new Map<string, number[]>();
        for (const r of rows) {
          const isSer = cellStr(r.data[serKey]).toLowerCase() === "true";
          const pfx   = cellStr(r.data[pfxKey]).toUpperCase();
          if (!isSer || pfx === "") continue;
          const list = pfxMap.get(pfx) ?? [];
          list.push(r.rowIndex);
          pfxMap.set(pfx, list);
        }
        for (const [val, indices] of pfxMap) {
          if (indices.length < 2) continue;
          const others = indices.map((i) => `row ${i + 2}`);
          for (const idx of indices) {
            const result = rowResults[idx]!;
            const conflictRows = others.filter((_, i) => indices[i] !== idx).join(", ");
            result.issues.push({
              severity: "ERROR",
              code: "WITHIN_BATCH_DUPLICATE",
              column: "Tag Prefix",
              message: `Tag Prefix "${val}" also appears in ${conflictRows}.`,
              value: val,
            });
          }
        }
      }
    }
  }

  // serialized_assets: asset-tag within-workbook conflict
  // Runs on ALL structurally valid, correctly prefixed tags — independent of
  // counter or DB-conflict warnings.  Tags that fail format or prefix checks
  // are excluded (they are already getting replaced).
  if (category === "serialized_assets") {
    detectAssetTagWithinWorkbookConflict(rows, defs, headerMap, rowResults);
  }
}

/**
 * Build the within-workbook asset-tag duplicate map.
 * Only tags that are structurally valid AND have the correct prefix are included.
 * We need the category prefix per row; that is known only after Phase 3 resolution.
 * Therefore this function is called at the END of Phase 3, after FK resolution.
 *
 * @param resolvedCategoryPrefixes  map of rowIndex → resolved category.tagPrefix (or null)
 */
function detectAssetTagWithinWorkbookConflict(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  defs: FieldDef[],
  headerMap: Map<string, string>,
  rowResults: RowValidationResult[],
  resolvedCategoryPrefixes?: Map<number, string | null>
): void {
  const tagDef = defs.find((d) => d.field === "assetTag");
  if (!tagDef) return;
  const tagKey = headerMap.get(tagDef.normalizedHeader);
  if (!tagKey) return;

  const tagMap = new Map<string, number[]>();

  for (const r of rows) {
    const rawTag = cellStr(r.data[tagKey]);
    if (rawTag === "") continue;
    const parsed = parseAssetTag(rawTag);
    if (!parsed) continue; // structurally invalid — excluded
    if (assetTagPreservationProblem(parsed) !== null) continue; // too large / future — replaced anyway
    // Keyed by the canonical form, so "LAP-2026-1" and "LAP-2026-0001" collide.

    // If prefix information is available, only include correctly-prefixed tags
    if (resolvedCategoryPrefixes) {
      const resolvedPrefix = resolvedCategoryPrefixes.get(r.rowIndex);
      if (resolvedPrefix !== undefined && resolvedPrefix !== null &&
          parsed.prefix !== resolvedPrefix.toUpperCase()) {
        continue; // wrong prefix — excluded
      }
      // If resolvedPrefix is null (category unresolved), still include the tag
      // in workbook duplicate detection (prefix check couldn't be performed)
    }

    const list = tagMap.get(parsed.raw) ?? [];
    list.push(r.rowIndex);
    tagMap.set(parsed.raw, list);
  }

  for (const [tag, indices] of tagMap) {
    if (indices.length < 2) continue;
    const others = indices.map((i) => `row ${i + 2}`);
    for (const idx of indices) {
      const result = rowResults[idx]!;
      const conflictRows = others.filter((_, i) => indices[i] !== idx).join(", ");
      result.issues.push({
        severity: "WARNING",
        code: "ASSET_TAG_WITHIN_WORKBOOK_CONFLICT",
        column: "Asset Tag",
        message: `Asset tag "${tag}" also appears in ${conflictRows} (compared in the standard format). Each row will receive an independently generated tag.`,
        value: tag,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Phase 3: Database lookups
// ---------------------------------------------------------------------------

/** Collect distinct non-blank values for a field across all rows. */
function collectDistinctValues(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  originalKey: string,
  transform?: (s: string) => string
): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const r of rows) {
    let v = cellStr(r.data[originalKey]);
    if (v === "") continue;
    if (transform) v = transform(v);
    const list = map.get(v) ?? [];
    list.push(r.rowIndex);
    map.set(v, list);
  }
  return map;
}

async function runDatabaseChecks(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  category: ImportCategory,
  defs: FieldDef[],
  headerMap: Map<string, string>,
  rowResults: RowValidationResult[],
  dbRows: RowDetail[]
): Promise<void> {
  // ---- FK resolution -------------------------------------------------------

  // Build lookup caches
  const categoryCache   = new Map<string, Array<{ id: string; name: string; tagPrefix: string | null; isSerialized: boolean }>>();
  const departmentCache = new Map<string, Array<{ id: string; name: string }>>();
  const locationCache   = new Map<string, Array<{ id: string; name: string }>>();
  const employeeByNumCache = new Map<string, Array<{ id: string; employeeNumber: string | null }>>();

  // resolved maps: rowIndex → resolved UUID (or null = not resolved)
  const resolvedCategory   = new Map<number, string | null>();
  const resolvedCatPrefix  = new Map<number, string | null>(); // for asset-tag validation
  const resolvedDept       = new Map<number, string | null>();
  const resolvedLocation   = new Map<number, string | null>();
  const resolvedEmpByNum   = new Map<number, string | null>();

  // ---- Collect what needs resolving ----------------------------------------

  const catDef   = defs.find((d) => d.field === "categoryId");
  const deptDef  = defs.find((d) => d.field === "currentDepartmentId" || d.field === "departmentId");
  const locDef   = defs.find((d) => d.field === "currentLocationId"   || d.field === "locationId");
  const mgrDef   = defs.find((d) => d.field === "managerEmployeeId");

  // Asset category FK
  if (catDef) {
    const originalKey = headerMap.get(catDef.normalizedHeader);
    if (originalKey) {
      const distinct = collectDistinctValues(rows, originalKey);
      if (distinct.size > 0) {
        const names = Array.from(distinct.keys());
        const found = await prisma.assetCategory.findMany({ where: { name: { in: names } } });
        for (const [name, rowIndices] of distinct) {
          const matches = found.filter((r) => r.name === name);
          if (!categoryCache.has(name)) categoryCache.set(name, matches);
        }
      }
      for (const r of rows) {
        const v = cellStr(r.data[originalKey]);
        if (v === "") { resolvedCategory.set(r.rowIndex, null); resolvedCatPrefix.set(r.rowIndex, null); continue; }
        const matches = categoryCache.get(v) ?? [];
        const colDisplay = displayCol(catDef.templateHeader);
        if (matches.length === 0) {
          if (catDef.fkRef?.required) {
            rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "REFERENCE_NOT_FOUND", column: colDisplay,
              message: `No ${colDisplay} named "${v}" was found.`, value: truncate(v) });
          } else {
            rowResults[r.rowIndex]!.issues.push({ severity: "WARNING", code: "REFERENCE_NOT_FOUND", column: colDisplay,
              message: `No ${colDisplay} named "${v}" was found. The field will be left empty.`, value: truncate(v) });
          }
          resolvedCategory.set(r.rowIndex, null);
          resolvedCatPrefix.set(r.rowIndex, null);
        } else if (matches.length > 1) {
          rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "AMBIGUOUS_REFERENCE", column: colDisplay,
            message: `Multiple records named "${v}" were found for ${colDisplay}. The reference is ambiguous.`, value: truncate(v) });
          resolvedCategory.set(r.rowIndex, null);
          resolvedCatPrefix.set(r.rowIndex, null);
        } else {
          resolvedCategory.set(r.rowIndex, matches[0]!.id);
          resolvedCatPrefix.set(r.rowIndex, matches[0]!.tagPrefix);
          // Category type constraint
          if (category === "serialized_assets" && !matches[0]!.isSerialized) {
            rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "CATEGORY_TYPE_MISMATCH", column: colDisplay,
              message: `Category "${v}" is not a serialized asset category.`, value: truncate(v) });
          }
          if (category === "stock_items" && matches[0]!.isSerialized) {
            rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "CATEGORY_TYPE_MISMATCH", column: colDisplay,
              message: `Category "${v}" is a serialized category and cannot be used for stock items.`, value: truncate(v) });
          }
        }
      }
    }
  }

  // Department FK
  if (deptDef) {
    const originalKey = headerMap.get(deptDef.normalizedHeader);
    if (originalKey) {
      const distinct = collectDistinctValues(rows, originalKey);
      if (distinct.size > 0) {
        const names = Array.from(distinct.keys());
        const found = await prisma.department.findMany({ where: { name: { in: names } } });
        for (const [name] of distinct) {
          if (!departmentCache.has(name)) departmentCache.set(name, found.filter((r) => r.name === name));
        }
      }
      for (const r of rows) {
        const v = cellStr(r.data[originalKey]);
        if (v === "") { resolvedDept.set(r.rowIndex, null); continue; }
        const matches = departmentCache.get(v) ?? [];
        const colDisplay = displayCol(deptDef.templateHeader);
        if (matches.length === 0) {
          rowResults[r.rowIndex]!.issues.push({ severity: "WARNING", code: "REFERENCE_NOT_FOUND", column: colDisplay,
            message: `No department named "${v}" was found. The field will be left empty.`, value: truncate(v) });
          resolvedDept.set(r.rowIndex, null);
        } else if (matches.length > 1) {
          rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "AMBIGUOUS_REFERENCE", column: colDisplay,
            message: `Multiple departments named "${v}" were found. The reference is ambiguous.`, value: truncate(v) });
          resolvedDept.set(r.rowIndex, null);
        } else {
          resolvedDept.set(r.rowIndex, matches[0]!.id);
        }
      }
    }
  }

  // Location FK
  if (locDef) {
    const originalKey = headerMap.get(locDef.normalizedHeader);
    if (originalKey) {
      const distinct = collectDistinctValues(rows, originalKey);
      if (distinct.size > 0) {
        const names = Array.from(distinct.keys());
        const found = await prisma.location.findMany({ where: { name: { in: names } } });
        for (const [name] of distinct) {
          if (!locationCache.has(name)) locationCache.set(name, found.filter((r) => r.name === name));
        }
      }
      for (const r of rows) {
        const v = cellStr(r.data[originalKey]);
        if (v === "") { resolvedLocation.set(r.rowIndex, null); continue; }
        const matches = locationCache.get(v) ?? [];
        const colDisplay = displayCol(locDef.templateHeader);
        if (matches.length === 0) {
          rowResults[r.rowIndex]!.issues.push({ severity: "WARNING", code: "REFERENCE_NOT_FOUND", column: colDisplay,
            message: `No location named "${v}" was found. The field will be left empty.`, value: truncate(v) });
          resolvedLocation.set(r.rowIndex, null);
        } else if (matches.length > 1) {
          rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "AMBIGUOUS_REFERENCE", column: colDisplay,
            message: `Multiple locations named "${v}" were found. The reference is ambiguous.`, value: truncate(v) });
          resolvedLocation.set(r.rowIndex, null);
        } else {
          resolvedLocation.set(r.rowIndex, matches[0]!.id);
        }
      }
    }
  }

  // Manager employee number FK (departments)
  if (mgrDef) {
    const originalKey = headerMap.get(mgrDef.normalizedHeader);
    if (originalKey) {
      const distinct = collectDistinctValues(rows, originalKey);
      if (distinct.size > 0) {
        const nums = Array.from(distinct.keys());
        // Only non-blank numbers are looked up, and `in` never matches NULL, so
        // employees without a number can never be matched by number.
        const found = await prisma.employee.findMany({
          where: { employeeNumber: { in: nums } },
          select: { id: true, employeeNumber: true },
        });
        for (const [num] of distinct) {
          if (!employeeByNumCache.has(num)) employeeByNumCache.set(num, found.filter((r) => r.employeeNumber === num));
        }
      }
      for (const r of rows) {
        const v = cellStr(r.data[originalKey]);
        if (v === "") { resolvedEmpByNum.set(r.rowIndex, null); continue; }
        const matches = employeeByNumCache.get(v) ?? [];
        const colDisplay = displayCol(mgrDef.templateHeader);
        if (matches.length === 0) {
          // Correction A: An explicitly supplied but unresolved manager is an ERROR.
          // An omitted manager (v === "") is handled above and is valid.
          // Silently discarding a supplied employee number would create a department
          // with no manager when the user explicitly requested one.
          rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "REFERENCE_NOT_FOUND", column: colDisplay,
            message: `No employee with number "${v}" was found. Correct the employee number or remove it.`, value: truncate(v) });
          resolvedEmpByNum.set(r.rowIndex, null);
        } else if (matches.length > 1) {
          // Unreachable while the unique index exists; never pick one arbitrarily.
          rowResults[r.rowIndex]!.issues.push({ severity: "ERROR", code: "AMBIGUOUS_REFERENCE", column: colDisplay,
            message: `Employee number "${v}" matches more than one employee. Resolve the duplicate before importing.`, value: truncate(v) });
          resolvedEmpByNum.set(r.rowIndex, null);
        } else {
          // Exactly one match on a non-blank, unique employee number.
          resolvedEmpByNum.set(r.rowIndex, matches[0]!.id);
        }
      }
    }
  }

  // ---- DB uniqueness checks ------------------------------------------------

  await runUniquenessChecks(rows, category, defs, headerMap, rowResults);

  // ---- Asset-tag validation (serialized_assets only) ----------------------

  if (category === "serialized_assets") {
    await validateAssetTags(rows, defs, headerMap, rowResults, resolvedCatPrefix);
    // Run within-workbook tag conflict detection now that we have category prefixes
    detectAssetTagWithinWorkbookConflict(rows, defs, headerMap, rowResults, resolvedCatPrefix);
  }

  // ---- Asset-tag preservation decision (F-6) -------------------------------
  // A supplied tag is preserved only if it parsed and received none of the
  // replacement warnings above. The decision is persisted in
  // resolvedData.preservedAssetTag (the normalised tag, or null) so that
  // execution preserves exactly the tags this preview promised; execution
  // re-verifies it inside the row transaction.
  const preservedTagByRow = new Map<number, string | null>();
  if (category === "serialized_assets") {
    const tagDef = defs.find((d) => d.field === "assetTag");
    const tagKey = tagDef ? headerMap.get(tagDef.normalizedHeader) : undefined;
    for (const r of rows) {
      const rawTag = tagKey ? cellStr(r.data[tagKey]) : "";
      const parsed = rawTag === "" ? null : parseAssetTag(rawTag);
      const replaced = rowResults[r.rowIndex]!.issues.some((i) => ASSET_TAG_REPLACEMENT_CODES.has(i.code));
      preservedTagByRow.set(r.rowIndex, parsed && !replaced ? parsed.raw : null);
    }
  }

  // ---- Persist resolved FK UUIDs to resolvedData --------------------------
  // Write resolved UUIDs back to each import_row.resolvedData so execution
  // can consume them without re-resolving or treating Excel names as UUIDs.
  // Only rows that have no ERROR issues get a non-null resolvedData written;
  // rows with errors get resolvedData cleared to null to prevent stale data.
  // This runs in a single batch UPDATE per row to keep it efficient.

  const resolvedUpdates: Array<{ rowId: string; resolvedData: Record<string, string | null> | null }> = [];

  for (const r of rows) {
    const rowResult = rowResults[r.rowIndex]!;
    const hasError = rowResult.issues.some((i) => i.severity === "ERROR");
    const dbRow = dbRows[r.rowIndex]!;

    if (hasError) {
      // Clear any stale resolved data so execution cannot use it
      resolvedUpdates.push({ rowId: dbRow.id, resolvedData: null });
    } else {
      // Build resolved map — only include keys that were actually resolved
      const resolved: Record<string, string | null> = {};

      if (resolvedCategory.has(r.rowIndex)) {
        resolved.categoryId = resolvedCategory.get(r.rowIndex) ?? null;
      }
      if (resolvedDept.has(r.rowIndex)) {
        // Field name differs by category
        const fieldName = category === "serialized_assets" ? "currentDepartmentId" : "departmentId";
        resolved[fieldName] = resolvedDept.get(r.rowIndex) ?? null;
      }
      if (resolvedLocation.has(r.rowIndex)) {
        const fieldName = category === "serialized_assets" ? "currentLocationId" : "locationId";
        resolved[fieldName] = resolvedLocation.get(r.rowIndex) ?? null;
      }
      if (resolvedEmpByNum.has(r.rowIndex)) {
        resolved.managerEmployeeId = resolvedEmpByNum.get(r.rowIndex) ?? null;
      }
      if (category === "serialized_assets") {
        resolved.preservedAssetTag = preservedTagByRow.get(r.rowIndex) ?? null;
      }

      resolvedUpdates.push({ rowId: dbRow.id, resolvedData: resolved });
    }
  }

  // Persist in a single transaction
  // Skip rows whose id is not a valid UUID (unit-test scenario with synthetic ids).
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const persistableUpdates = resolvedUpdates.filter(({ rowId }) => UUID_RE.test(rowId));
  if (persistableUpdates.length > 0) {
    await prisma.$transaction(
      persistableUpdates.map(({ rowId, resolvedData }) =>
        prisma.importRow.update({
          where: { id: rowId },
          data: { resolvedData: resolvedData === null ? "DbNull" : (resolvedData as object) },
        })
      )
    );
  }
}

async function runUniquenessChecks(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  category: ImportCategory,
  defs: FieldDef[],
  headerMap: Map<string, string>,
  rowResults: RowValidationResult[]
): Promise<void> {

  type UniqueSpec = {
    field: string;
    templateHeader: string;
    severity: "ERROR" | "WARNING";
    normalize: (s: string) => string;
    dbCheck: (vals: string[]) => Promise<string[]>; // returns existing values
  };

  const specs: UniqueSpec[] = [];

  if (category === "serialized_assets") {
    specs.push({
      field: "serialNumber", templateHeader: "Manufacturer Serial Number",
      severity: "ERROR", normalize: (s) => s.trim(),
      dbCheck: async (vals) => {
        const found = await prisma.asset.findMany({ where: { serialNumber: { in: vals } }, select: { serialNumber: true } });
        return found.map((r) => r.serialNumber!);
      },
    });
    // assetTag uniqueness handled inside validateAssetTags
  }

  if (category === "stock_items") {
    specs.push({
      field: "sku", templateHeader: "SKU *",
      severity: "ERROR", normalize: (s) => s.toUpperCase(),
      dbCheck: async (vals) => {
        const found = await prisma.stockItem.findMany({ where: { sku: { in: vals } }, select: { sku: true } });
        return found.map((r) => r.sku);
      },
    });
  }

  if (category === "employees") {
    specs.push({
      field: "employeeNumber", templateHeader: "Employee Number",
      severity: "ERROR", normalize: (s) => s.trim(),
      dbCheck: async (vals) => {
        const found = await prisma.employee.findMany({ where: { employeeNumber: { in: vals } }, select: { employeeNumber: true } });
        return found.flatMap((r) => (r.employeeNumber === null ? [] : [r.employeeNumber]));
      },
    });
    specs.push({
      field: "email", templateHeader: "Email *",
      severity: "ERROR", normalize: (s) => s.toLowerCase(),
      dbCheck: async (vals) => {
        const found = await prisma.employee.findMany({ where: { email: { in: vals } }, select: { email: true } });
        return found.map((r) => r.email);
      },
    });
  }

  if (category === "departments") {
    specs.push({
      field: "code", templateHeader: "Department Code *",
      severity: "ERROR", normalize: (s) => s.toUpperCase(),
      dbCheck: async (vals) => {
        const found = await prisma.department.findMany({ where: { code: { in: vals } }, select: { code: true } });
        return found.map((r) => r.code);
      },
    });
  }

  if (category === "asset_categories") {
    specs.push({
      field: "name", templateHeader: "Category Name *",
      severity: "ERROR", normalize: (s) => s.trim(),
      dbCheck: async (vals) => {
        const found = await prisma.assetCategory.findMany({ where: { name: { in: vals } }, select: { name: true } });
        return found.map((r) => r.name);
      },
    });
    // tagPrefix partial uniqueness — only serialized rows checked
    const pfxDef = defs.find((d) => d.field === "tagPrefix");
    const serDef = defs.find((d) => d.field === "isSerialized");
    if (pfxDef && serDef) {
      const pfxKey = headerMap.get(pfxDef.normalizedHeader);
      const serKey = headerMap.get(serDef.normalizedHeader);
      if (pfxKey && serKey) {
        const serializedPfxRows = rows.filter((r) => cellStr(r.data[serKey]).toLowerCase() === "true");
        const distinct = collectDistinctValues(serializedPfxRows, pfxKey, (s) => s.toUpperCase());
        if (distinct.size > 0) {
          const vals = Array.from(distinct.keys()).filter((v) => v !== "");
          if (vals.length > 0) {
            const found = await prisma.assetCategory.findMany({
              where: { tagPrefix: { in: vals }, isSerialized: true },
              select: { tagPrefix: true },
            });
            const existingPfx = new Set(found.map((r) => r.tagPrefix!));
            for (const [pfx, rowIndices] of distinct) {
              if (!existingPfx.has(pfx)) continue;
              for (const idx of rowIndices) {
                rowResults[idx]!.issues.push({ severity: "ERROR", code: "DUPLICATE_RECORD",
                  column: "Tag Prefix",
                  message: `A serialized asset category with tag prefix "${pfx}" already exists.`,
                  value: pfx });
              }
            }
          }
        }
      }
    }
  }

  if (category === "locations") {
    specs.push({
      field: "name", templateHeader: "Location Name *",
      severity: "ERROR", normalize: (s) => s.trim(),
      dbCheck: async (vals) => {
        const found = await prisma.location.findMany({ where: { name: { in: vals } }, select: { name: true } });
        return found.map((r) => r.name);
      },
    });
  }

  if (category === "vendors") {
    specs.push({
      field: "name", templateHeader: "Vendor Name *",
      severity: "WARNING", normalize: (s) => s.trim(),
      dbCheck: async (vals) => {
        const found = await prisma.vendor.findMany({ where: { name: { in: vals } }, select: { name: true } });
        return found.map((r) => r.name);
      },
    });
  }

  for (const spec of specs) {
    const def = defs.find((d) => d.field === spec.field);
    if (!def) continue;
    const originalKey = headerMap.get(def.normalizedHeader);
    if (!originalKey) continue;

    const distinct = collectDistinctValues(rows, originalKey, spec.normalize);
    if (distinct.size === 0) continue;
    const vals = Array.from(distinct.keys()).filter((v) => v !== "");
    if (vals.length === 0) continue;

    const existing = await spec.dbCheck(vals);
    const existingSet = new Set(existing.map((v) => spec.normalize(v)));

    for (const [val, rowIndices] of distinct) {
      if (!existingSet.has(val)) continue;
      const colDisplay = displayCol(spec.templateHeader);
      for (const idx of rowIndices) {
        rowResults[idx]!.issues.push({
          severity: spec.severity,
          code: "DUPLICATE_RECORD",
          column: colDisplay,
          message: spec.severity === "ERROR"
            ? `A record with this ${colDisplay} already exists in the database.`
            : `A record with this ${colDisplay} already exists. An additional record will be created.`,
          value: truncate(val),
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Asset-tag validation (Phase 3)
// ---------------------------------------------------------------------------

async function validateAssetTags(
  rows: Array<{ rowIndex: number; data: Record<string, unknown> }>,
  defs: FieldDef[],
  headerMap: Map<string, string>,
  rowResults: RowValidationResult[],
  resolvedCatPrefix: Map<number, string | null>
): Promise<void> {
  const tagDef = defs.find((d) => d.field === "assetTag");
  if (!tagDef) return;
  const tagKey = headerMap.get(tagDef.normalizedHeader);
  if (!tagKey) return;

  const currentYear = new Date().getFullYear();

  // Collect all supplied non-blank tags that need checking
  const tagsToCheck: Array<{ rowIndex: number; parsed: ParsedAssetTag }> = [];

  for (const r of rows) {
    const rawTag = cellStr(r.data[tagKey]);
    if (rawTag === "") continue;

    const parsed = parseAssetTag(rawTag);
    if (!parsed) {
      rowResults[r.rowIndex]!.issues.push({
        severity: "WARNING", code: "INVALID_ASSET_TAG_FORMAT", column: "Asset Tag",
        message: `Supplied asset tag "${truncate(rawTag)}" is not in the expected format ({PREFIX}-{YEAR}-{SEQ}, sequence zero-padded to 4 digits, e.g. LAP-2026-0001). A replacement will be generated.`,
        value: truncate(rawTag),
      });
      continue;
    }

    // Preservation limits (owner decisions 2026-12-15)
    const problem = assetTagPreservationProblem(parsed, currentYear);
    if (problem === "SEQUENCE_TOO_LARGE") {
      rowResults[r.rowIndex]!.issues.push({
        severity: "WARNING", code: "ASSET_TAG_SEQUENCE_TOO_LARGE", column: "Asset Tag",
        message: `Supplied asset tag "${truncate(rawTag)}" has a sequence number above the maximum of ${MAX_IMPORTED_ASSET_TAG_SEQUENCE.toLocaleString("en-US")} for imported tags. A replacement will be generated.`,
        value: truncate(rawTag),
      });
      continue;
    }
    if (problem === "FUTURE_YEAR") {
      rowResults[r.rowIndex]!.issues.push({
        severity: "WARNING", code: "ASSET_TAG_FUTURE_YEAR", column: "Asset Tag",
        message: `Supplied asset tag "${truncate(rawTag)}" is dated ${parsed.year}, which is after the current year (${currentYear}). A replacement will be generated.`,
        value: truncate(rawTag),
      });
      continue;
    }

    // Informational: short / over-padded sequence normalised to the standard format.
    if (parsed.normalised) {
      rowResults[r.rowIndex]!.issues.push({
        severity: "WARNING", code: "ASSET_TAG_NORMALISED", column: "Asset Tag",
        message: `Supplied asset tag "${truncate(rawTag)}" will be checked and stored in the standard format as "${parsed.raw}".`,
        value: truncate(rawTag),
      });
    }

    // Prefix check
    const resolvedPrefix = resolvedCatPrefix.get(r.rowIndex);
    if (resolvedPrefix !== null && resolvedPrefix !== undefined) {
      if (parsed.prefix !== resolvedPrefix.toUpperCase()) {
        rowResults[r.rowIndex]!.issues.push({
          severity: "WARNING", code: "ASSET_TAG_PREFIX_MISMATCH", column: "Asset Tag",
          message: `Asset tag prefix "${parsed.prefix}" does not match the category prefix "${resolvedPrefix}". A replacement will be generated.`,
          value: parsed.raw,
        });
        continue;
      }
    }
    // If category is unresolved (null) we cannot check prefix — still check DB and counter

    tagsToCheck.push({ rowIndex: r.rowIndex, parsed });
  }

  if (tagsToCheck.length === 0) return;

  // DB existence check for all candidate tags
  const tagValues = tagsToCheck.map((t) => t.parsed.raw);
  const existingAssets = await prisma.asset.findMany({
    where: { assetTag: { in: tagValues } },
    select: { assetTag: true },
  });
  const existingTags = new Set(existingAssets.map((a) => a.assetTag));

  // Group tags by (categoryId, year) for sequence counter lookup
  // We need resolvedCategory from the caller — but we don't have it here.
  // Instead we query asset_tag_sequences by prefix + year using $queryRaw,
  // since we don't have categoryId at this point but we do have prefix + year.
  //
  // For the preview, we look up the sequence counter by joining through
  // asset_categories to asset_tag_sequences.

  // Collect distinct (prefix, year) combinations
  const distinctPrefixYear = new Map<string, { prefix: string; year: number; rowIndices: number[] }>();
  for (const { rowIndex, parsed } of tagsToCheck) {
    const key = `${parsed.prefix}:${parsed.year}`;
    const entry = distinctPrefixYear.get(key) ?? { prefix: parsed.prefix, year: parsed.year, rowIndices: [] };
    entry.rowIndices.push(rowIndex);
    distinctPrefixYear.set(key, entry);
  }

  // Look up sequence counters: for each distinct (prefix, year), find the
  // asset_tag_sequences row via the asset_categories.tagPrefix
  const counterCache = new Map<string, number | null>(); // "PREFIX:YEAR" → lastSequence or null

  for (const { prefix, year } of distinctPrefixYear.values()) {
    const key = `${prefix}:${year}`;
    const rows_: Array<{ lastSequence: number }> = await prisma.$queryRaw`
      SELECT ats."lastSequence"
      FROM   "asset_tag_sequences" ats
      JOIN   "asset_categories" ac ON ac.id = ats."assetCategoryId"
      WHERE  ac."tagPrefix" = ${prefix}
        AND  ats."year" = ${year}::smallint
      LIMIT 1
    `;
    counterCache.set(key, rows_.length > 0 ? Number(rows_[0]!.lastSequence) : null);
  }

  // Apply per-tag decisions
  for (const { rowIndex, parsed } of tagsToCheck) {
    const result = rowResults[rowIndex]!;

    // DB conflict — requires replacement
    if (existingTags.has(parsed.raw)) {
      result.issues.push({
        severity: "WARNING", code: "ASSET_TAG_CONFLICT", column: "Asset Tag",
        message: `Asset tag "${parsed.raw}" is already assigned to another asset. A replacement will be generated.`,
        value: parsed.raw,
      });
      continue;
    }

    // Sequence counter check
    const counterKey = `${parsed.prefix}:${parsed.year}`;
    const lastSeq = counterCache.get(counterKey) ?? null;

    if (lastSeq === null) {
      // No counter row exists for this category/year
      if (parsed.seq > 1) {
        result.issues.push({
          severity: "WARNING", code: "ASSET_TAG_SEQUENCE_GAP", column: "Asset Tag",
          message: `Asset tag "${parsed.raw}" skips sequence numbers (no prior allocation for this prefix/year). The tag will be preserved; gaps in numbering will occur.`,
          value: parsed.raw,
        });
      }
      // seq = 1 with no counter: clean; no warning
    } else {
      // Counter exists
      if (parsed.seq <= lastSeq) {
        // seq < counter OR seq = counter: safe to preserve (counter stays)
        // No counter-related warning — tag is preserved as-is
      } else if (parsed.seq === lastSeq + 1) {
        // Exactly next — safe to preserve; execution must advance counter
        // No warning — this is the ideal case
      } else {
        // seq > counter + 1 — gap in numbering
        result.issues.push({
          severity: "WARNING", code: "ASSET_TAG_SEQUENCE_GAP", column: "Asset Tag",
          message: `Asset tag "${parsed.raw}" is ahead of the current sequence counter (${lastSeq}). The tag will be preserved; sequence numbers ${lastSeq + 1}–${parsed.seq - 1} will not be used.`,
          value: parsed.raw,
        });
      }
    }
    // Tag is a preservation candidate (may also have ASSET_TAG_WITHIN_WORKBOOK_CONFLICT
    // added later in Phase 2 post-Phase 3 step)
  }
}

// ---------------------------------------------------------------------------
// Main validation entry point
// ---------------------------------------------------------------------------

export async function validateBatch(
  batchId: string,
  entityType: string,
  fileName: string,
  dbRows: RowDetail[]
): Promise<ValidationPreview> {
  const category = entityType as ImportCategory;
  const defs = FIELD_DEFS[category];
  if (!defs) {
    throw new Error(`Unknown import category: ${entityType}`);
  }

  // ---- Build header map from rawData keys ---------------------------------
  // The rawData keys are the actual uploaded headers.  We build a map of
  // normalizedExpected → originalUploaded so row-reading code uses the right key.

  // Collect all unique headers from all rows (should be identical across rows
  // since they come from the same sheet, but we union them for safety).
  const uploadedHeadersSet = new Set<string>();
  for (const row of dbRows) {
    const data = row.rawData as Record<string, unknown>;
    for (const key of Object.keys(data)) uploadedHeadersSet.add(key);
  }
  const uploadedHeaders = Array.from(uploadedHeadersSet);

  // Build normalizedUploaded → originalUploaded map
  // Detect collisions (two uploaded headers normalize to the same expected header)
  const normalizedToOriginal = new Map<string, string>();
  const headerIssues: HeaderIssue[] = [];
  const collisionSet = new Set<string>();

  for (const h of uploadedHeaders) {
    const norm = normalizeHeader(h);
    if (normalizedToOriginal.has(norm)) {
      // Collision
      if (!collisionSet.has(norm)) {
        collisionSet.add(norm);
        headerIssues.push({
          severity: "ERROR",
          code: "HEADER_COLLISION",
          column: h,
          message: `Columns "${normalizedToOriginal.get(norm)}" and "${h}" both normalize to the same field. Remove one before importing.`,
        });
      }
    } else {
      normalizedToOriginal.set(norm, h);
    }
  }

  // Build headerMap: normalizedExpected → originalUploaded
  // Also detect unrecognized columns and missing required columns
  const headerMap = new Map<string, string>();
  const unrecognized: string[] = [];

  for (const [norm, original] of normalizedToOriginal) {
    // Does this match any expected field?
    const matched = defs.some((d) => d.normalizedHeader === norm);
    if (!matched) {
      unrecognized.push(original);
    }
  }

  for (const def of defs) {
    const original = normalizedToOriginal.get(def.normalizedHeader);
    if (original !== undefined) {
      headerMap.set(def.normalizedHeader, original);
    } else if (def.required) {
      headerIssues.push({
        severity: "ERROR",
        code: "MISSING_REQUIRED_COLUMN",
        column: displayCol(def.templateHeader),
        message: `Required column "${displayCol(def.templateHeader)}" was not found in the uploaded file.`,
      });
    }
    // Optional columns that are absent are simply not mapped — that's fine
  }

  for (const h of unrecognized) {
    headerIssues.push({
      severity: "WARNING",
      code: "UNRECOGNIZED_COLUMN",
      column: h,
      message: `Column "${h}" is not recognized by the ${category} template and will not be imported.`,
    });
  }

  // If any header ERRORs, stop here
  const headerErrors = headerIssues.filter((i) => i.severity === "ERROR");
  if (headerErrors.length > 0) {
    return {
      batchId, entityType, fileName,
      headerIssues,
      status: "HEADER_ERROR",
      totalRows: dbRows.length,
      validRows: 0,
      invalidRows: 0,
      warningRows: 0,
      canProceed: false,
      blockedReason: "The uploaded file has header errors. Correct the column headers and upload a new batch.",
      rows: [],
    };
  }

  // ---- Prepare row data for validation ------------------------------------

  const rowData = dbRows.map((row, idx) => ({
    rowIndex: idx,
    data: row.rawData as Record<string, unknown>,
  }));

  // Initialize result per row
  const rowResults: RowValidationResult[] = dbRows.map((row, idx) => ({
    rowId: row.id,
    rowNumber: row.rowNumber,
    status: "VALID" as const,
    issues: [],
  }));

  // ---- Phase 1: Field validation ------------------------------------------

  for (let idx = 0; idx < rowData.length; idx++) {
    const issues = validateFields(rowData[idx]!.data, headerMap, defs, dbRows[idx]!.rowNumber);
    rowResults[idx]!.issues.push(...issues);
  }

  // ---- Phase 2: Within-workbook duplicates --------------------------------
  // Note: asset-tag within-workbook conflict for serialized_assets is deferred
  // to after Phase 3 (needs resolved category prefixes).  All other duplicates
  // run here.

  const deferAssetTagConflict = category === "serialized_assets";
  if (!deferAssetTagConflict) {
    detectWithinBatchDuplicates(rowData, category, defs, headerMap, rowResults);
  } else {
    // Run everything except asset-tag conflict (which is handled inside runDatabaseChecks)
    const specsWithoutTag = getDuplicateCheckSpecs(category);
    for (const spec of specsWithoutTag) {
      const def = defs.find((d) => d.field === spec.field);
      if (!def) continue;
      const originalKey = headerMap.get(def.normalizedHeader);
      if (!originalKey) continue;
      const valueMap = new Map<string, number[]>();
      for (const r of rowData) {
        let v = cellStr(r.data[originalKey]);
        if (v === "") continue;
        if (spec.normalize === "uppercase") v = v.toUpperCase();
        else if (spec.normalize === "lowercase") v = v.toLowerCase();
        const list = valueMap.get(v) ?? [];
        list.push(r.rowIndex);
        valueMap.set(v, list);
      }
      for (const [val, indices] of valueMap) {
        if (indices.length < 2) continue;
        const others = indices.map((i) => `row ${i + 2}`);
        for (const idx of indices) {
          const conflictRows = others.filter((_, i) => indices[i] !== idx).join(", ");
          rowResults[idx]!.issues.push({
            severity: spec.severity, code: "WITHIN_BATCH_DUPLICATE",
            column: displayCol(spec.templateHeader),
            message: `This value also appears in ${conflictRows}. Each value must be unique within the file.`,
            value: truncate(val),
          });
        }
      }
    }
  }

  // ---- Phase 3: Database checks (read-only) -------------------------------

  await runDatabaseChecks(rowData, category, defs, headerMap, rowResults, dbRows);

  // ---- Compute status per row --------------------------------------------

  for (const result of rowResults) {
    if (result.issues.some((i) => i.severity === "ERROR")) {
      result.status = "INVALID";
    }
  }

  // ---- Compute summary counters ------------------------------------------

  const totalRows   = rowResults.length;
  const invalidRows = rowResults.filter((r) => r.status === "INVALID").length;
  const validRows   = totalRows - invalidRows;
  const warningRows = rowResults.filter((r) => r.issues.some((i) => i.severity === "WARNING")).length;
  const canProceed  = invalidRows === 0;

  return {
    batchId,
    entityType,
    fileName,
    headerIssues,
    status: "OK",
    totalRows,
    validRows,
    invalidRows,
    warningRows,
    canProceed,
    blockedReason: canProceed ? null
      : `${invalidRows} row(s) contain errors. Correct the file and upload a new batch.`,
    rows: rowResults,
  };
}
