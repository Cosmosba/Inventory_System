/**
 * Reporting Export Service — Stage 5.8.6
 *
 * Per-report definitions used by the GET /api/reports/exports/:reportType
 * endpoint.  Each definition exposes:
 *
 *   - `columns`        — ordered column specs, with a `kind` flag that drives
 *                        CSV formula-injection handling:
 *                           kind='text'  → the extracted string is untrusted
 *                                          free text (name, notes, description)
 *                                          and is passed through escapeCsvText
 *                                          on the way out.
 *                           kind='typed' → the extractor has already rendered
 *                                          a well-formed system value
 *                                          (number, decimal, date, UUID, enum,
 *                                          foreign-key id); CSV quoting applies
 *                                          only where structurally required
 *                                          and no apostrophe prefix is added.
 *   - `parseFilter(query)` — Zod-driven parse of the HTTP query.
 *   - `count(filter)`      — preflight count, identical WHERE clause to
 *                            `iterate`; a separate query, so concurrent
 *                            writes can make the two differ.
 *   - `iterate(filter)`    — async-generator yielding row objects in a
 *                            id order (see Pagination guarantees).
 *   - `filenameBase`       — leading segment of the download filename.
 *
 * Pagination guarantees
 * ---------------------
 * Row-level iterators page with `WHERE id > :lastId ORDER BY id`.
 *
 * Guaranteed: no row is returned twice, and every row that exists and matches
 * the filter for the whole export is returned exactly once.
 *
 * NOT guaranteed: a consistent snapshot.  Each page is a separate query, and
 * ids are random UUIDs, so a row inserted during the export appears only if its
 * id sorts after the current position.  Rows updated or deleted mid-export may
 * appear in either state or not at all, and the total can differ from the
 * preflight count.  The controller's hard row caps apply regardless.
 *
 * Prisma's `cursor` + `skip: 1` is deliberately not used: if the cursor row is
 * deleted the export ends early, and if it stops matching the filter the next
 * valid row is skipped.
 *
 * Reuse
 * -----
 * Aggregated reports (assets-by-category, assets-by-department,
 * assets-by-location, purchases-by-vendor, assets-value) delegate directly
 * to the Stage 5.8.1–5.8.2 service functions — no duplicate business logic.
 */

import { z } from "zod";
import prisma from "../config/database.js";
import {
  getAssetsByCategory,
  getAssetsByDepartment,
  getAssetsByLocation,
  getAssetValueSummary,
  getVendorPurchaseActivity,
} from "./reportingService.js";
import type { Decimal } from "../../generated/prisma/internal/prismaNamespace.js";
import { formatEmployeeLabel } from "../utils/employeeLabel.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export const REPORT_TYPES = [
  "assets-inventory",
  "assets-by-category",
  "assets-by-department",
  "assets-by-location",
  "assets-expiring-warranties",
  "assets-value",
  "stock-summary",
  "stock-movements",
  "purchases-summary",
  "purchases-outstanding",
  "purchases-by-vendor",
  "assignments-history",
  "maintenance-records",
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export type ColumnKind = "text" | "typed";

export interface ReportColumn<TRow> {
  header: string;
  kind: ColumnKind;
  extract: (row: TRow) => string | null;
}

export interface ReportDefinition<TFilter, TRow> {
  reportType: ReportType;
  columns: ReadonlyArray<ReportColumn<TRow>>;
  parseFilter: (query: unknown) =>
    | { ok: true; filter: TFilter }
    | { ok: false; errors: Record<string, string[] | undefined> };
  count: (filter: TFilter) => Promise<number>;
  iterate: (filter: TFilter) => AsyncIterable<TRow>;
  filenameBase: string;
  /** Appended to the filename when a date window is in play. */
  filenameRange?: (filter: TFilter) => string | undefined;
}

/** Erased-row definition used by the controller.  Downcast at the boundary. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyReportDefinition = ReportDefinition<any, any>;

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const EXPORT_CHUNK_SIZE = 500;

/**
 * Per-request cache for aggregated reports whose `count` and `iterate` would
 * otherwise each run the aggregation query and could disagree under concurrent
 * writes (parallel tests, or concurrent production activity between the
 * preflight count and the iterator).  Keyed on the parsed filter object,
 * which the controller creates once per request, so two requests never share
 * state and the WeakMap entry is released when the request completes.
 */
const AGGREGATE_CACHE = new WeakMap<object, Promise<readonly unknown[]>>();

function cachedAggregate<T>(filter: object, fn: () => Promise<T[]>): Promise<T[]> {
  const existing = AGGREGATE_CACHE.get(filter) as Promise<T[]> | undefined;
  if (existing) return existing;
  const p = fn();
  AGGREGATE_CACHE.set(filter, p as unknown as Promise<readonly unknown[]>);
  return p;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const baseDateRangeSchema = z.object({
  dateFrom: z.string().regex(ISO_DATE, "dateFrom must be YYYY-MM-DD").optional(),
  dateTo:   z.string().regex(ISO_DATE, "dateTo must be YYYY-MM-DD").optional(),
});

/** Inclusive UTC-day window.  Same convention as reportingService. */
function buildDateFilter(
  dateFrom?: string,
  dateTo?: string,
): { gte?: Date; lt?: Date } | undefined {
  if (!dateFrom && !dateTo) return undefined;
  const filter: { gte?: Date; lt?: Date } = {};
  if (dateFrom) filter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  if (dateTo) {
    const upper = new Date(`${dateTo}T00:00:00.000Z`);
    upper.setUTCDate(upper.getUTCDate() + 1);
    filter.lt = upper;
  }
  return filter;
}

/** Suffix like `20240101-to-20240331` or `20240101-onwards` etc. */
function dateRangeSuffix(dateFrom?: string, dateTo?: string): string | undefined {
  const f = dateFrom?.replace(/-/g, "");
  const t = dateTo?.replace(/-/g, "");
  if (f && t) return `${f}-to-${t}`;
  if (f)      return `${f}-onwards`;
  if (t)      return `up-to-${t}`;
  return undefined;
}

const UUID_SCHEMA = z.string().uuid();

/** Restricts `where` to rows after the last one already returned. */
function afterCursor<W extends object>(
  where: W,
  cursor: string | null,
): { AND: Array<W | { id: { gt: string } }> } {
  return { AND: cursor === null ? [where] : [where, { id: { gt: cursor } }] };
}

/**
 * Keyset-paginated iterator template.
 *
 * `fetchPage` must accept the current cursor id (or null for the first page)
 * and return the next page of rows (max `EXPORT_CHUNK_SIZE`), already ordered
 * by `id` ascending.  The template handles end-of-stream detection and cursor
 * advancement.
 */
async function* cursorIterate<TRow extends { id: string }>(
  fetchPage: (cursorId: string | null, take: number) => Promise<TRow[]>,
): AsyncGenerator<TRow, void, void> {
  let cursor: string | null = null;
  // No inner cap: the controller enforces the row limits, before and during iteration.
  for (;;) {
    const page = await fetchPage(cursor, EXPORT_CHUNK_SIZE);
    if (page.length === 0) return;
    for (const row of page) yield row;
    if (page.length < EXPORT_CHUNK_SIZE) return;
    cursor = page[page.length - 1]!.id;
  }
}

// ---------------------------------------------------------------------------
// 1. assets-inventory
// ---------------------------------------------------------------------------

const assetsInventoryFilterSchema = z.object({
  categoryId:   UUID_SCHEMA.optional(),
  departmentId: UUID_SCHEMA.optional(),
  locationId:   UUID_SCHEMA.optional(),
  status: z.enum(["AVAILABLE", "ASSIGNED", "UNDER_MAINTENANCE", "RETIRED", "DISPOSED"]).optional(),
  condition: z.enum(["NEW", "GOOD", "FAIR", "POOR", "DAMAGED"]).optional(),
});
type AssetsInventoryFilter = z.infer<typeof assetsInventoryFilterSchema>;

interface AssetInventoryRow {
  id: string;
  assetTag: string;
  serialNumber: string | null;
  name: string;
  manufacturer: string | null;
  model: string | null;
  status: string;
  condition: string;
  category: { name: string } | null;
  currentDepartment: { name: string } | null;
  currentLocation: { name: string } | null;
  currentAssignee: { firstName: string; lastName: string; employeeNumber: string | null } | null;
  purchaseDate: Date | null;
  purchaseCost: Decimal | null;
  warrantyExpiryDate: Date | null;
  createdAt: Date;
}

function buildAssetsInventoryWhere(filter: AssetsInventoryFilter) {
  return {
    ...(filter.categoryId   ? { categoryId: filter.categoryId }           : {}),
    ...(filter.departmentId ? { currentDepartmentId: filter.departmentId } : {}),
    ...(filter.locationId   ? { currentLocationId: filter.locationId }     : {}),
    ...(filter.status       ? { status: filter.status }                    : {}),
    ...(filter.condition    ? { condition: filter.condition }              : {}),
  };
}

const assetsInventoryDef: ReportDefinition<AssetsInventoryFilter, AssetInventoryRow> = {
  reportType: "assets-inventory",
  filenameBase: "assets-inventory",
  columns: [
    { header: "Asset Tag",        kind: "text",  extract: (r) => r.assetTag },
    { header: "Serial Number",    kind: "text",  extract: (r) => r.serialNumber },
    { header: "Name",             kind: "text",  extract: (r) => r.name },
    { header: "Category",         kind: "text",  extract: (r) => r.category?.name ?? null },
    { header: "Manufacturer",     kind: "text",  extract: (r) => r.manufacturer },
    { header: "Model",            kind: "text",  extract: (r) => r.model },
    { header: "Status",           kind: "typed", extract: (r) => r.status },
    { header: "Condition",        kind: "typed", extract: (r) => r.condition },
    { header: "Department",       kind: "text",  extract: (r) => r.currentDepartment?.name ?? null },
    { header: "Location",         kind: "text",  extract: (r) => r.currentLocation?.name ?? null },
    { header: "Current Assignee", kind: "text",  extract: (r) =>
      r.currentAssignee
        ? formatEmployeeLabel(r.currentAssignee.firstName, r.currentAssignee.lastName, r.currentAssignee.employeeNumber)
        : null },
    { header: "Purchase Date",    kind: "typed", extract: (r) =>
      r.purchaseDate ? r.purchaseDate.toISOString().slice(0, 10) : null },
    { header: "Purchase Cost",    kind: "typed", extract: (r) =>
      r.purchaseCost !== null ? r.purchaseCost.toFixed(2) : null },
    { header: "Warranty Expiry",  kind: "typed", extract: (r) =>
      r.warrantyExpiryDate ? r.warrantyExpiryDate.toISOString().slice(0, 10) : null },
    { header: "Registered At",    kind: "typed", extract: (r) => r.createdAt.toISOString() },
  ],
  parseFilter: (query) => {
    const r = assetsInventoryFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: (filter) => prisma.asset.count({ where: buildAssetsInventoryWhere(filter) }),
  iterate: (filter) => cursorIterate<AssetInventoryRow>(async (cursor, take) =>
    prisma.asset.findMany({
      where: afterCursor(buildAssetsInventoryWhere(filter), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, assetTag: true, serialNumber: true, name: true,
        manufacturer: true, model: true, status: true, condition: true,
        category:          { select: { name: true } },
        currentDepartment: { select: { name: true } },
        currentLocation:   { select: { name: true } },
        currentAssignee:   { select: { firstName: true, lastName: true, employeeNumber: true } },
        purchaseDate: true, purchaseCost: true, warrantyExpiryDate: true, createdAt: true,
      },
    })),
};

// ---------------------------------------------------------------------------
// 2. assets-expiring-warranties — row-level
// ---------------------------------------------------------------------------

const assetsExpiringFilterSchema = z.object({
  days: z.coerce.number().int().min(1).max(3650).default(30),
});
type AssetsExpiringFilter = z.infer<typeof assetsExpiringFilterSchema>;

interface AssetExpiringRow {
  id: string;
  assetTag: string;
  name: string;
  warrantyExpiryDate: Date;
  status: string;
  condition: string;
  category: { name: string };
  currentLocation: { name: string } | null;
}

function expiringWindow(days: number): { gte: Date; lt: Date } {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const upper = new Date(today);
  upper.setUTCDate(upper.getUTCDate() + days + 1);
  return { gte: today, lt: upper };
}

const assetsExpiringDef: ReportDefinition<AssetsExpiringFilter, AssetExpiringRow> = {
  reportType: "assets-expiring-warranties",
  filenameBase: "assets-expiring-warranties",
  columns: [
    { header: "Asset Tag",       kind: "text",  extract: (r) => r.assetTag },
    { header: "Name",            kind: "text",  extract: (r) => r.name },
    { header: "Category",        kind: "text",  extract: (r) => r.category.name },
    { header: "Status",          kind: "typed", extract: (r) => r.status },
    { header: "Condition",       kind: "typed", extract: (r) => r.condition },
    { header: "Location",        kind: "text",  extract: (r) => r.currentLocation?.name ?? null },
    { header: "Warranty Expiry", kind: "typed", extract: (r) => r.warrantyExpiryDate.toISOString().slice(0, 10) },
  ],
  parseFilter: (query) => {
    const r = assetsExpiringFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: (filter) => prisma.asset.count({ where: { warrantyExpiryDate: expiringWindow(filter.days) } }),
  iterate: (filter) => cursorIterate<AssetExpiringRow>(async (cursor, take) =>
    prisma.asset.findMany({
      where: afterCursor({ warrantyExpiryDate: expiringWindow(filter.days) }, cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, assetTag: true, name: true, status: true, condition: true,
        warrantyExpiryDate: true,
        category:        { select: { name: true } },
        currentLocation: { select: { name: true } },
      },
    }) as unknown as Promise<AssetExpiringRow[]>),
};

// ---------------------------------------------------------------------------
// 3. stock-summary — row-level stock item listing
// ---------------------------------------------------------------------------

interface StockSummaryRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  currentQuantity: number;
  minimumQuantity: number;
  category: { name: string } | null;
  notes: string | null;
}

const emptyFilterSchema = z.object({}).strict();
type EmptyFilter = Record<string, never>;

const stockSummaryDef: ReportDefinition<EmptyFilter, StockSummaryRow> = {
  reportType: "stock-summary",
  filenameBase: "stock-summary",
  columns: [
    { header: "SKU",             kind: "text",  extract: (r) => r.sku },
    { header: "Name",            kind: "text",  extract: (r) => r.name },
    { header: "Category",        kind: "text",  extract: (r) => r.category?.name ?? null },
    { header: "Unit",            kind: "text",  extract: (r) => r.unit },
    { header: "Current Quantity", kind: "typed", extract: (r) => String(r.currentQuantity) },
    { header: "Minimum Quantity", kind: "typed", extract: (r) => String(r.minimumQuantity) },
    { header: "Notes",           kind: "text",  extract: (r) => r.notes },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: () => prisma.stockItem.count(),
  iterate: () => cursorIterate<StockSummaryRow>(async (cursor, take) =>
    prisma.stockItem.findMany({
      where: afterCursor({}, cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, sku: true, name: true, unit: true,
        currentQuantity: true, minimumQuantity: true, notes: true,
        category: { select: { name: true } },
      },
    })),
};

// ---------------------------------------------------------------------------
// 4. stock-movements — row-level, date-filterable
// ---------------------------------------------------------------------------

const stockMovementsFilterSchema = baseDateRangeSchema.extend({
  stockItemId: UUID_SCHEMA.optional(),
});
type StockMovementsFilter = z.infer<typeof stockMovementsFilterSchema>;

interface StockMovementRow {
  id: string;
  createdAt: Date;
  movementType: string;
  quantity: number;
  quantityBefore: number;
  quantityAfter: number;
  reference: string | null;
  notes: string | null;
  stockItem: { sku: string; name: string };
  issuedToEmployee: { firstName: string; lastName: string; employeeNumber: string | null } | null;
  issuedToDepartment: { name: string } | null;
  performedBy: { username: string } | null;
}

function buildStockMovementsWhere(filter: StockMovementsFilter) {
  const dateFilter = buildDateFilter(filter.dateFrom, filter.dateTo);
  return {
    ...(dateFilter        ? { createdAt: dateFilter }        : {}),
    ...(filter.stockItemId ? { stockItemId: filter.stockItemId } : {}),
  };
}

const stockMovementsDef: ReportDefinition<StockMovementsFilter, StockMovementRow> = {
  reportType: "stock-movements",
  filenameBase: "stock-movements",
  columns: [
    { header: "Timestamp",    kind: "typed", extract: (r) => r.createdAt.toISOString() },
    { header: "SKU",          kind: "text",  extract: (r) => r.stockItem.sku },
    { header: "Stock Item",   kind: "text",  extract: (r) => r.stockItem.name },
    { header: "Movement",     kind: "typed", extract: (r) => r.movementType },
    { header: "Quantity",     kind: "typed", extract: (r) => String(r.quantity) },
    { header: "Before",       kind: "typed", extract: (r) => String(r.quantityBefore) },
    { header: "After",        kind: "typed", extract: (r) => String(r.quantityAfter) },
    { header: "Issued To (Employee)",   kind: "text", extract: (r) =>
      r.issuedToEmployee
        ? formatEmployeeLabel(r.issuedToEmployee.firstName, r.issuedToEmployee.lastName, r.issuedToEmployee.employeeNumber)
        : null },
    { header: "Issued To (Department)", kind: "text", extract: (r) => r.issuedToDepartment?.name ?? null },
    { header: "Reference",    kind: "text",  extract: (r) => r.reference },
    { header: "Notes",        kind: "text",  extract: (r) => r.notes },
    { header: "Performed By", kind: "text",  extract: (r) => r.performedBy?.username ?? null },
  ],
  parseFilter: (query) => {
    const r = stockMovementsFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  filenameRange: (filter) => dateRangeSuffix(filter.dateFrom, filter.dateTo),
  count: (filter) => prisma.stockMovement.count({ where: buildStockMovementsWhere(filter) }),
  iterate: (filter) => cursorIterate<StockMovementRow>(async (cursor, take) =>
    prisma.stockMovement.findMany({
      where: afterCursor(buildStockMovementsWhere(filter), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, createdAt: true, movementType: true,
        quantity: true, quantityBefore: true, quantityAfter: true,
        reference: true, notes: true,
        stockItem:          { select: { sku: true, name: true } },
        issuedToEmployee:   { select: { firstName: true, lastName: true, employeeNumber: true } },
        issuedToDepartment: { select: { name: true } },
        performedBy:        { select: { username: true } },
      },
    })),
};

// ---------------------------------------------------------------------------
// 5. purchases-summary — row-level, filterable by vendor/status/date
// ---------------------------------------------------------------------------

const purchasesSummaryFilterSchema = baseDateRangeSchema.extend({
  vendorId: UUID_SCHEMA.optional(),
  status: z.enum(["DRAFT", "CONFIRMED", "RECEIVED", "CANCELLED"]).optional(),
});
type PurchasesSummaryFilter = z.infer<typeof purchasesSummaryFilterSchema>;

interface PurchaseSummaryRow {
  id: string;
  referenceNumber: string;
  purchaseDate: Date;
  status: string;
  totalAmount: Decimal;
  documentReference: string | null;
  vendor: { name: string };
  createdBy: { username: string } | null;
}

function buildPurchasesSummaryWhere(filter: PurchasesSummaryFilter) {
  const dateFilter = buildDateFilter(filter.dateFrom, filter.dateTo);
  return {
    ...(dateFilter    ? { purchaseDate: dateFilter } : {}),
    ...(filter.vendorId ? { vendorId: filter.vendorId } : {}),
    ...(filter.status   ? { status: filter.status }     : {}),
  };
}

const purchasesSummaryDef: ReportDefinition<PurchasesSummaryFilter, PurchaseSummaryRow> = {
  reportType: "purchases-summary",
  filenameBase: "purchases-summary",
  columns: [
    { header: "Reference Number", kind: "text",  extract: (r) => r.referenceNumber },
    { header: "Vendor",           kind: "text",  extract: (r) => r.vendor.name },
    { header: "Purchase Date",    kind: "typed", extract: (r) => r.purchaseDate.toISOString().slice(0, 10) },
    { header: "Status",           kind: "typed", extract: (r) => r.status },
    { header: "Total Amount",     kind: "typed", extract: (r) => r.totalAmount.toFixed(2) },
    { header: "Document Reference", kind: "text", extract: (r) => r.documentReference },
    { header: "Created By",       kind: "text",  extract: (r) => r.createdBy?.username ?? null },
  ],
  parseFilter: (query) => {
    const r = purchasesSummaryFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  filenameRange: (filter) => dateRangeSuffix(filter.dateFrom, filter.dateTo),
  count: (filter) => prisma.purchase.count({ where: buildPurchasesSummaryWhere(filter) }),
  iterate: (filter) => cursorIterate<PurchaseSummaryRow>(async (cursor, take) =>
    prisma.purchase.findMany({
      where: afterCursor(buildPurchasesSummaryWhere(filter), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, referenceNumber: true, purchaseDate: true, status: true,
        totalAmount: true, documentReference: true,
        vendor:    { select: { name: true } },
        createdBy: { select: { username: true } },
      },
    })),
};

// ---------------------------------------------------------------------------
// 6. purchases-outstanding — row-level by outstanding purchase line
// ---------------------------------------------------------------------------

interface OutstandingPurchaseLineRow {
  id: string;
  description: string;
  quantity: number;
  quantityReceived: number;
  unitCost: Decimal;
  purchase: {
    id: string;
    referenceNumber: string;
    purchaseDate: Date;
    vendor: { name: string };
  };
}

const purchasesOutstandingWhere = () => ({
  purchase: { status: "CONFIRMED" as const },
  quantityReceived: { lt: prisma.purchaseItem.fields.quantity },
});

const purchasesOutstandingDef: ReportDefinition<EmptyFilter, OutstandingPurchaseLineRow> = {
  reportType: "purchases-outstanding",
  filenameBase: "purchases-outstanding",
  columns: [
    { header: "Reference Number",      kind: "text",  extract: (r) => r.purchase.referenceNumber },
    { header: "Vendor",                 kind: "text",  extract: (r) => r.purchase.vendor.name },
    { header: "Purchase Date",          kind: "typed", extract: (r) => r.purchase.purchaseDate.toISOString().slice(0, 10) },
    { header: "Item Description",       kind: "text",  extract: (r) => r.description },
    { header: "Quantity Ordered",       kind: "typed", extract: (r) => String(r.quantity) },
    { header: "Quantity Received",      kind: "typed", extract: (r) => String(r.quantityReceived) },
    { header: "Quantity Outstanding",   kind: "typed", extract: (r) => String(r.quantity - r.quantityReceived) },
    { header: "Unit Cost",              kind: "typed", extract: (r) => r.unitCost.toFixed(2) },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: () => prisma.purchaseItem.count({ where: purchasesOutstandingWhere() }),
  iterate: () => cursorIterate<OutstandingPurchaseLineRow>(async (cursor, take) =>
    prisma.purchaseItem.findMany({
      where: afterCursor(purchasesOutstandingWhere(), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, description: true, quantity: true, quantityReceived: true, unitCost: true,
        purchase: {
          select: {
            id: true, referenceNumber: true, purchaseDate: true,
            vendor: { select: { name: true } },
          },
        },
      },
    })),
};

// ---------------------------------------------------------------------------
// 7. assignments-history — row-level, filterable
// ---------------------------------------------------------------------------

const assignmentsHistoryFilterSchema = baseDateRangeSchema.extend({
  employeeId:   UUID_SCHEMA.optional(),
  departmentId: UUID_SCHEMA.optional(),
  state: z.enum(["open", "closed", "all"]).default("all"),
});
type AssignmentsHistoryFilter = z.infer<typeof assignmentsHistoryFilterSchema>;

interface AssignmentHistoryRow {
  id: string;
  assignedAt: Date;
  returnedAt: Date | null;
  expectedReturnDate: Date | null;
  notes: string | null;
  returnNotes: string | null;
  returnCondition: string | null;
  asset:      { assetTag: string; name: string };
  employee:   { firstName: string; lastName: string; employeeNumber: string | null };
  department: { name: string } | null;
  location:   { name: string } | null;
  assignedBy: { username: string } | null;
  returnedBy: { username: string } | null;
}

function buildAssignmentsHistoryWhere(filter: AssignmentsHistoryFilter) {
  const dateFilter = buildDateFilter(filter.dateFrom, filter.dateTo);
  const where: Record<string, unknown> = {
    ...(dateFilter        ? { assignedAt: dateFilter }           : {}),
    ...(filter.employeeId   ? { employeeId: filter.employeeId }   : {}),
    ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
  };
  if (filter.state === "open")   where.returnedAt = null;
  if (filter.state === "closed") where.NOT = { returnedAt: null };
  return where;
}

const assignmentsHistoryDef: ReportDefinition<AssignmentsHistoryFilter, AssignmentHistoryRow> = {
  reportType: "assignments-history",
  filenameBase: "assignments-history",
  columns: [
    { header: "Asset Tag",            kind: "text",  extract: (r) => r.asset.assetTag },
    { header: "Asset Name",           kind: "text",  extract: (r) => r.asset.name },
    { header: "Employee",             kind: "text",  extract: (r) =>
      `${r.employee.firstName} ${r.employee.lastName}` },
    { header: "Employee Number",      kind: "text",  extract: (r) => r.employee.employeeNumber },
    { header: "Department",           kind: "text",  extract: (r) => r.department?.name ?? null },
    { header: "Location",             kind: "text",  extract: (r) => r.location?.name ?? null },
    { header: "Assigned At",          kind: "typed", extract: (r) => r.assignedAt.toISOString() },
    { header: "Expected Return",      kind: "typed", extract: (r) =>
      r.expectedReturnDate ? r.expectedReturnDate.toISOString().slice(0, 10) : null },
    { header: "Returned At",          kind: "typed", extract: (r) =>
      r.returnedAt ? r.returnedAt.toISOString() : null },
    { header: "Return Condition",     kind: "typed", extract: (r) => r.returnCondition },
    { header: "Assignment Notes",     kind: "text",  extract: (r) => r.notes },
    { header: "Return Notes",         kind: "text",  extract: (r) => r.returnNotes },
    { header: "Assigned By",          kind: "text",  extract: (r) => r.assignedBy?.username ?? null },
    { header: "Returned By",          kind: "text",  extract: (r) => r.returnedBy?.username ?? null },
  ],
  parseFilter: (query) => {
    const r = assignmentsHistoryFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  filenameRange: (filter) => dateRangeSuffix(filter.dateFrom, filter.dateTo),
  count: (filter) => prisma.assetAssignment.count({ where: buildAssignmentsHistoryWhere(filter) }),
  iterate: (filter) => cursorIterate<AssignmentHistoryRow>(async (cursor, take) =>
    prisma.assetAssignment.findMany({
      where: afterCursor(buildAssignmentsHistoryWhere(filter), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, assignedAt: true, returnedAt: true, expectedReturnDate: true,
        notes: true, returnNotes: true, returnCondition: true,
        asset:      { select: { assetTag: true, name: true } },
        employee:   { select: { firstName: true, lastName: true, employeeNumber: true } },
        department: { select: { name: true } },
        location:   { select: { name: true } },
        assignedBy: { select: { username: true } },
        returnedBy: { select: { username: true } },
      },
    })),
};

// ---------------------------------------------------------------------------
// 8. maintenance-records — row-level, filterable
// ---------------------------------------------------------------------------

const maintenanceRecordsFilterSchema = baseDateRangeSchema.extend({
  status:     z.enum(["REPORTED", "IN_PROGRESS", "RESOLVED", "CANCELLED"]).optional(),
  technician: z.string().min(1).max(150).optional(),
});
type MaintenanceRecordsFilter = z.infer<typeof maintenanceRecordsFilterSchema>;

interface MaintenanceRecordRow {
  id: string;
  reportedDate: Date;
  startedDate: Date | null;
  resolvedDate: Date | null;
  status: string;
  problemDescription: string;
  repairDescription: string | null;
  repairCost: Decimal | null;
  technician: string | null;
  asset: { assetTag: string; name: string };
  assignedTo: { username: string } | null;
  createdBy:  { username: string } | null;
}

function buildMaintenanceRecordsWhere(filter: MaintenanceRecordsFilter) {
  const dateFilter = buildDateFilter(filter.dateFrom, filter.dateTo);
  return {
    ...(dateFilter    ? { reportedDate: dateFilter } : {}),
    ...(filter.status   ? { status: filter.status }    : {}),
    ...(filter.technician ? { technician: filter.technician } : {}),
  };
}

const maintenanceRecordsDef: ReportDefinition<MaintenanceRecordsFilter, MaintenanceRecordRow> = {
  reportType: "maintenance-records",
  filenameBase: "maintenance-records",
  columns: [
    { header: "Asset Tag",         kind: "text",  extract: (r) => r.asset.assetTag },
    { header: "Asset Name",        kind: "text",  extract: (r) => r.asset.name },
    { header: "Status",            kind: "typed", extract: (r) => r.status },
    { header: "Reported Date",     kind: "typed", extract: (r) => r.reportedDate.toISOString().slice(0, 10) },
    { header: "Started Date",      kind: "typed", extract: (r) => r.startedDate ? r.startedDate.toISOString().slice(0, 10) : null },
    { header: "Resolved Date",     kind: "typed", extract: (r) => r.resolvedDate ? r.resolvedDate.toISOString().slice(0, 10) : null },
    { header: "Technician",        kind: "text",  extract: (r) => r.technician },
    { header: "Assigned To",       kind: "text",  extract: (r) => r.assignedTo?.username ?? null },
    { header: "Created By",        kind: "text",  extract: (r) => r.createdBy?.username ?? null },
    { header: "Repair Cost",       kind: "typed", extract: (r) =>
      r.repairCost !== null ? r.repairCost.toFixed(2) : null },
    { header: "Problem",           kind: "text",  extract: (r) => r.problemDescription },
    { header: "Repair",            kind: "text",  extract: (r) => r.repairDescription },
  ],
  parseFilter: (query) => {
    const r = maintenanceRecordsFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  filenameRange: (filter) => dateRangeSuffix(filter.dateFrom, filter.dateTo),
  count: (filter) => prisma.maintenanceRecord.count({ where: buildMaintenanceRecordsWhere(filter) }),
  iterate: (filter) => cursorIterate<MaintenanceRecordRow>(async (cursor, take) =>
    prisma.maintenanceRecord.findMany({
      where: afterCursor(buildMaintenanceRecordsWhere(filter), cursor),
      orderBy: { id: "asc" },
      take,
      select: {
        id: true, reportedDate: true, startedDate: true, resolvedDate: true,
        status: true, problemDescription: true, repairDescription: true,
        repairCost: true, technician: true,
        asset:      { select: { assetTag: true, name: true } },
        assignedTo: { select: { username: true } },
        createdBy:  { select: { username: true } },
      },
    })),
};

// ---------------------------------------------------------------------------
// 9. assets-by-category / department / location — aggregated
// ---------------------------------------------------------------------------

interface CategoryAggRow { categoryId: string; categoryName: string; count: number }
interface DeptAggRow     { departmentId: string | null; departmentName: string | null; count: number }
interface LocAggRow      { locationId: string | null;   locationName: string | null;   count: number }

const assetsByCategoryDef: ReportDefinition<EmptyFilter, CategoryAggRow> = {
  reportType: "assets-by-category",
  filenameBase: "assets-by-category",
  columns: [
    { header: "Category ID",   kind: "typed", extract: (r) => r.categoryId },
    { header: "Category Name", kind: "text",  extract: (r) => r.categoryName },
    { header: "Asset Count",   kind: "typed", extract: (r) => String(r.count) },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: async (f) => (await cachedAggregate(f, () => getAssetsByCategory())).length,
  iterate: async function* (f) {
    for (const item of await cachedAggregate(f, () => getAssetsByCategory())) yield item;
  },
};

const assetsByDepartmentDef: ReportDefinition<EmptyFilter, DeptAggRow> = {
  reportType: "assets-by-department",
  filenameBase: "assets-by-department",
  columns: [
    { header: "Department ID",   kind: "typed", extract: (r) => r.departmentId },
    { header: "Department Name", kind: "text",  extract: (r) => r.departmentName },
    { header: "Asset Count",     kind: "typed", extract: (r) => String(r.count) },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: async (f) => (await cachedAggregate(f, () => getAssetsByDepartment())).length,
  iterate: async function* (f) {
    for (const item of await cachedAggregate(f, () => getAssetsByDepartment())) yield item;
  },
};

const assetsByLocationDef: ReportDefinition<EmptyFilter, LocAggRow> = {
  reportType: "assets-by-location",
  filenameBase: "assets-by-location",
  columns: [
    { header: "Location ID",   kind: "typed", extract: (r) => r.locationId },
    { header: "Location Name", kind: "text",  extract: (r) => r.locationName },
    { header: "Asset Count",   kind: "typed", extract: (r) => String(r.count) },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: async (f) => (await cachedAggregate(f, () => getAssetsByLocation())).length,
  iterate: async function* (f) {
    for (const item of await cachedAggregate(f, () => getAssetsByLocation())) yield item;
  },
};

// ---------------------------------------------------------------------------
// 10. assets-value — single-row summary
// ---------------------------------------------------------------------------

interface AssetValueRow {
  totalValue: string;
  coveredAssets: number;
  totalAssets: number;
  uncoveredAssets: number;
  note: string;
}

const assetsValueDef: ReportDefinition<EmptyFilter, AssetValueRow> = {
  reportType: "assets-value",
  filenameBase: "assets-value",
  columns: [
    { header: "Total Recorded Value", kind: "typed", extract: (r) => r.totalValue },
    { header: "Assets with Cost",     kind: "typed", extract: (r) => String(r.coveredAssets) },
    { header: "Total Assets",         kind: "typed", extract: (r) => String(r.totalAssets) },
    { header: "Assets without Cost",  kind: "typed", extract: (r) => String(r.uncoveredAssets) },
    { header: "Coverage Note",        kind: "text",  extract: (r) => r.note },
  ],
  parseFilter: (query) => {
    const r = emptyFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: {} as EmptyFilter }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  count: async (f) => (await cachedAggregate(f, async () => [await getAssetValueSummary()])).length,
  iterate: async function* (f) {
    for (const row of await cachedAggregate(f, async () => [await getAssetValueSummary()])) yield row;
  },
};

// ---------------------------------------------------------------------------
// 11. purchases-by-vendor — aggregated
// ---------------------------------------------------------------------------

const purchasesByVendorFilterSchema = baseDateRangeSchema;
type PurchasesByVendorFilter = z.infer<typeof purchasesByVendorFilterSchema>;

interface VendorAggRow {
  vendorId: string;
  vendorName: string;
  purchaseCount: number;
  totalValue: string;
}

const purchasesByVendorDef: ReportDefinition<PurchasesByVendorFilter, VendorAggRow> = {
  reportType: "purchases-by-vendor",
  filenameBase: "purchases-by-vendor",
  columns: [
    { header: "Vendor ID",      kind: "typed", extract: (r) => r.vendorId },
    { header: "Vendor Name",    kind: "text",  extract: (r) => r.vendorName },
    { header: "Purchase Count", kind: "typed", extract: (r) => String(r.purchaseCount) },
    { header: "Total Value",    kind: "typed", extract: (r) => r.totalValue },
  ],
  parseFilter: (query) => {
    const r = purchasesByVendorFilterSchema.safeParse(query);
    return r.success
      ? { ok: true, filter: r.data }
      : { ok: false, errors: r.error.flatten().fieldErrors };
  },
  filenameRange: (filter) => dateRangeSuffix(filter.dateFrom, filter.dateTo),
  count: async (filter) =>
    (await cachedAggregate(filter, () => getVendorPurchaseActivity(filter))).length,
  iterate: async function* (filter) {
    for (const item of await cachedAggregate(filter, () => getVendorPurchaseActivity(filter))) yield item;
  },
};

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const REGISTRY: Record<ReportType, AnyReportDefinition> = {
  "assets-inventory":           assetsInventoryDef as AnyReportDefinition,
  "assets-by-category":         assetsByCategoryDef as AnyReportDefinition,
  "assets-by-department":       assetsByDepartmentDef as AnyReportDefinition,
  "assets-by-location":         assetsByLocationDef as AnyReportDefinition,
  "assets-expiring-warranties": assetsExpiringDef as AnyReportDefinition,
  "assets-value":               assetsValueDef as AnyReportDefinition,
  "stock-summary":              stockSummaryDef as AnyReportDefinition,
  "stock-movements":            stockMovementsDef as AnyReportDefinition,
  "purchases-summary":          purchasesSummaryDef as AnyReportDefinition,
  "purchases-outstanding":      purchasesOutstandingDef as AnyReportDefinition,
  "purchases-by-vendor":        purchasesByVendorDef as AnyReportDefinition,
  "assignments-history":        assignmentsHistoryDef as AnyReportDefinition,
  "maintenance-records":        maintenanceRecordsDef as AnyReportDefinition,
};

export function getReportDefinition(
  reportType: ReportType,
): AnyReportDefinition {
  return REGISTRY[reportType];
}

export function isReportType(value: unknown): value is ReportType {
  return typeof value === "string" && (REPORT_TYPES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Row-cell CSV / XLSX extraction helpers (used by the controller)
// ---------------------------------------------------------------------------

/**
 * Render a row into an ordered array of CSV cell strings, already escaped
 * according to each column's `kind`.  Text columns go through
 * `escapeCsvText` (formula-injection + quoting); typed columns are written
 * verbatim but still quoted when they contain structural characters.
 */
export function renderRowAsCsvCells(
  def: AnyReportDefinition,
  row: unknown,
): string[] {
  const out: string[] = new Array(def.columns.length);
  for (let i = 0; i < def.columns.length; i++) {
    const col = def.columns[i]!;
    const raw = col.extract(row);
    if (raw === null || raw === undefined) {
      out[i] = "";
      continue;
    }
    if (col.kind === "text") {
      out[i] = __escapeText(raw);
    } else {
      out[i] = __quoteTypedIfNeeded(raw);
    }
  }
  return out;
}

/**
 * Render a row into an ordered array of XLSX cell values (always strings).
 * xlsxBuilder renders inline strings, so these values are never formula-
 * evaluated regardless of content; we still pass the extracted strings
 * through so numeric / date / enum values remain readable.
 */
export function renderRowAsXlsxCells(
  def: AnyReportDefinition,
  row: unknown,
): string[] {
  const out: string[] = new Array(def.columns.length);
  for (let i = 0; i < def.columns.length; i++) {
    const col = def.columns[i]!;
    const raw = col.extract(row);
    out[i] = raw === null || raw === undefined ? "" : raw;
  }
  return out;
}

// Internal helpers kept here (not re-exported) so the module stays self-
// contained — the public helpers live in csvWriter.ts and this module simply
// delegates to them.
import { escapeCsvText as __escapeText } from "../utils/csvWriter.js";

function __quoteTypedIfNeeded(s: string): string {
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r") || /^\s/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
