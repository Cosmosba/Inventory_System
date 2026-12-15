/**
 * F-6 (supplied Asset Tag preservation) and F-7 (supplied employee Status)
 * — regression tests against the live database.
 *
 * F-6
 *   AT-1  Parsing: canonical normalisation, limits (999,999; not future).
 *   AT-2  Valid unique tag → preserved; note PRESERVED; rawData unchanged;
 *         new counter created at the tag's sequence (gap is a warning only).
 *   AT-3  Lower-case tag → preserved, normalised to upper case.
 *   AT-4  Invalid tags → replaced (INVALID_FORMAT), original kept in history.
 *   AT-5  Wrong prefix → replaced (PREFIX_MISMATCH).
 *   AT-6  Tag of an existing asset → replaced (CONFLICT_EXISTING_ASSET).
 *   AT-7  Same tag on several rows → all replaced (DUPLICATE_IN_IMPORT),
 *         other rows unaffected.
 *   AT-8  Counter: never moves backwards, advances to higher preserved
 *         sequences, per-year counters, generation continues above.
 *   AT-9  Tag taken between validation and execution → replaced, no duplicate,
 *         counter change rolled back.
 *   AT-10 Concurrency: simultaneous imports of the same tag → exactly one
 *         asset gets it; mixed concurrent preserve/generate → no duplicates.
 *   AT-11 Batch validated without a decision, or a tampered decision →
 *         replaced (NOT_CONFIRMED_BY_VALIDATION).
 *   AT-12 Blank / absent tag → generated, no note.
 *   AT-13 executionNotes exposed through getBatchResult and row listing.
 *   AT-14 Sequence limit 999,999 (boundary, replacement, counter untouched).
 *   AT-15 Year limit: current/earlier preserved, future replaced; execution
 *         re-checks even if validation's decision says otherwise.
 *   AT-16 Short/over-padded sequences normalised before uniqueness checks
 *         (existing asset, other rows), original kept in rawData + notes.
 *   AT-17 Concurrency: simultaneous imports of two spellings of one tag.
 *
 * F-7
 *   ST-1  Every supported status persisted (case-insensitive) and audited.
 *   ST-2  Blank cell or absent column → ACTIVE.
 *   ST-3  Unsupported values → row-level INVALID_ENUM error; execution of a
 *         batch that bypassed validation aborts and creates nothing.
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
  parseAssetTag,
  assetTagPreservationProblem,
  MAX_IMPORTED_ASSET_TAG_SEQUENCE,
  type ValidationPreview,
} from "../services/importValidationService.js";
import {
  executeBatch,
  type AssetTagExecutionNote,
  type ExecutionOutcome,
} from "../services/importExecutionService.js";
import { getBatchResult } from "../services/importResultService.js";
import { listBatchRows } from "../services/importBatchService.js";
import { generateAssetTag } from "../services/assetTagService.js";
import { EmployeeStatus } from "../../generated/prisma/enums.js";
import type { ImportCategory } from "../services/importTemplateService.js";
import type { RowDetail } from "../services/importBatchService.js";

// ---------------------------------------------------------------------------
// Sentinels and cleanup
// ---------------------------------------------------------------------------

const HEX = randomBytes(4).toString("hex");
const TAG = `f67${HEX}`;
const YEAR = new Date().getFullYear();
let counter = 0;
const n = () => ++counter;

function letters(len: number): string {
  return Array.from(randomBytes(len), (b) => String.fromCharCode(65 + (b % 26))).join("");
}

const batchIds: string[] = [];
const categoryIds: string[] = [];

after(async () => {
  const assets = await prisma.asset.findMany({ where: { categoryId: { in: categoryIds } }, select: { id: true } });
  const emps = await prisma.employee.findMany({ where: { email: { startsWith: `${TAG}-` } }, select: { id: true } });
  const ids = [...assets.map((a) => a.id), ...emps.map((e) => e.id)];
  await prisma.auditLog.deleteMany({ where: { entityId: { in: ids } } });
  await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } });
  await prisma.asset.deleteMany({ where: { categoryId: { in: categoryIds } } });
  await prisma.employee.deleteMany({ where: { email: { startsWith: `${TAG}-` } } });
  await prisma.assetTagSequence.deleteMany({ where: { assetCategoryId: { in: categoryIds } } });
  await prisma.assetCategory.deleteMany({ where: { id: { in: categoryIds } } });
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function newCategory(): Promise<{ id: string; name: string; prefix: string }> {
  const prefix = letters(5);
  const c = await prisma.assetCategory.create({
    data: { name: `${TAG} cat ${n()}`, tagPrefix: prefix, isSerialized: true },
    select: { id: true, name: true },
  });
  categoryIds.push(c.id);
  return { ...c, prefix };
}

/** Upload rows through the real xlsx builder/parser and run validation. */
async function stage(
  category: ImportCategory,
  headers: string[],
  rows: string[][]
): Promise<{ batchId: string; preview: ValidationPreview }> {
  const parsed = parseXlsx(buildXlsxBuffer({
    sheetName: "Import",
    columns: headers.map((h) => ({ header: h, width: 20 })),
    exampleRows: rows,
  }));
  const batch = await prisma.importBatch.create({
    data: {
      fileName: `${TAG}.xlsx`, entityType: category, totalRows: parsed.rowCount, status: "PENDING",
      rows: { create: parsed.rows.map((r, i) => ({ rowNumber: i + 2, rawData: r as object, status: "PENDING" })) },
    },
    select: { id: true },
  });
  batchIds.push(batch.id);
  const dbRows = (await prisma.importRow.findMany({
    where: { batchId: batch.id }, orderBy: { rowNumber: "asc" },
  })) as unknown as RowDetail[];
  const preview = await validateBatch(batch.id, category, `${TAG}.xlsx`, dbRows);
  return { batchId: batch.id, preview };
}

interface RunRow {
  rowNumber: number;
  status: string;
  errorMessage: string | null;
  createdEntityId: string | null;
  rawData: Record<string, unknown>;
  note: AssetTagExecutionNote | null;
  assetTag: string | null;
}

async function run(batchId: string): Promise<{ outcome: ExecutionOutcome; rows: RunRow[] }> {
  const outcome = await executeBatch(batchId, null);
  return { outcome, rows: await rowsOf(batchId) };
}

async function rowsOf(batchId: string): Promise<RunRow[]> {
  const rows = await prisma.importRow.findMany({
    where: { batchId }, orderBy: { rowNumber: "asc" },
    select: { rowNumber: true, status: true, errorMessage: true, createdEntityId: true, rawData: true, executionNotes: true },
  });
  const out: RunRow[] = [];
  for (const r of rows) {
    const asset = r.createdEntityId
      ? await prisma.asset.findUnique({ where: { id: r.createdEntityId }, select: { assetTag: true } })
      : null;
    const notes = r.executionNotes as { assetTag?: AssetTagExecutionNote } | null;
    out.push({
      rowNumber: r.rowNumber, status: r.status, errorMessage: r.errorMessage,
      createdEntityId: r.createdEntityId, rawData: r.rawData as Record<string, unknown>,
      note: notes?.assetTag ?? null, assetTag: asset?.assetTag ?? null,
    });
  }
  return out;
}

const ASSET_HEADERS = ["Asset Name *", "Category Name *", "Condition *", "Asset Tag"];
const assetRow = (catName: string, tag: string): string[] => [`${TAG} asset ${n()}`, catName, "GOOD", tag];

async function counterOf(categoryId: string, year = YEAR): Promise<number | null> {
  const r = await prisma.assetTagSequence.findUnique({
    where: { assetCategoryId_year: { assetCategoryId: categoryId, year } },
  });
  return r ? r.lastSequence : null;
}

function codes(preview: ValidationPreview, i = 0): string[] {
  return preview.rows[i]!.issues.map((x) => x.code);
}

const GENERATED = (prefix: string) => new RegExp(`^${prefix}-${YEAR}-\\d{4,}$`);

// ===========================================================================
// F-6
// ===========================================================================

describe("AT-1 asset-tag parsing", () => {
  it("accepts the standard form (case-insensitive, trimmed)", () => {
    assert.equal(parseAssetTag("LAP-2026-0001")?.raw, "LAP-2026-0001");
    assert.equal(parseAssetTag("lap-2026-0042")?.raw, "LAP-2026-0042");
    assert.equal(parseAssetTag("  LAP-2026-0042 ")?.raw, "LAP-2026-0042");
    assert.equal(parseAssetTag("MON-2026-10000")?.seq, 10000);
    assert.equal(parseAssetTag("LAP-2026-0001")?.normalised, false);
    assert.equal(parseAssetTag("lap-2026-0001")?.normalised, false, "case alone is not padding normalisation");
  });
  it("normalises short and over-padded sequences to the standard format", () => {
    for (const t of ["LAP-2026-1", "LAP-2026-01", "LAP-2026-001", "LAP-2026-00001", "lap-2026-000000001"]) {
      const p = parseAssetTag(t)!;
      assert.equal(p.raw, "LAP-2026-0001", t);
      assert.equal(p.seq, 1);
      assert.equal(p.normalised, true, t);
    }
    assert.equal(parseAssetTag("LAP-2026-042")?.raw, "LAP-2026-0042");
    assert.equal(parseAssetTag("LAP-2026-010000")?.raw, "LAP-2026-10000");
  });
  it("rejects what is not a tag", () => {
    for (const t of ["LAP-2026-0000", "LAP-2026-0", "LAP-1999-0001", "L-2026-0001", "TOOLNG-2026-0001",
                     "LAP2026-0001", "LAP-26-0001", "LAP-2026-", "MY-TAG", "LA1-2026-0001"]) {
      assert.equal(parseAssetTag(t), null, t);
    }
  });
  it("preservation limits: sequence ≤ 999,999 and year ≤ current year", () => {
    const y = 2026;
    assert.equal(MAX_IMPORTED_ASSET_TAG_SEQUENCE, 999_999);
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2026-999999")!, y), null);
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2026-1000000")!, y), "SEQUENCE_TOO_LARGE");
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2026-0001000000")!, y), "SEQUENCE_TOO_LARGE");
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2026-99999999999999999999999")!, y), "SEQUENCE_TOO_LARGE");
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2026-0001")!, y), null);
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2000-0001")!, y), null);
    assert.equal(assetTagPreservationProblem(parseAssetTag("LAP-2027-0001")!, y), "FUTURE_YEAR");
    // Default current year is computed at call time.
    const now = new Date().getFullYear();
    assert.equal(assetTagPreservationProblem(parseAssetTag(`LAP-${now}-0001`)!), null);
    assert.equal(assetTagPreservationProblem(parseAssetTag(`LAP-${now + 1}-0001`)!), "FUTURE_YEAR");
  });
});

describe("AT-2 valid, unique supplied tag is preserved", () => {
  it("asset gets the tag, note says PRESERVED, rawData keeps the original, counter created", async () => {
    const cat = await newCategory();
    const tag = `${cat.prefix}-${YEAR}-0007`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    assert.equal(preview.canProceed, true);
    // No counter yet and seq 7 > 1: informational gap warning only.
    assert.deepEqual(codes(preview), ["ASSET_TAG_SEQUENCE_GAP"]);
    assert.equal(preview.rows[0]!.issues[0]!.severity, "WARNING");

    const { outcome, rows } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    assert.equal(rows[0]!.status, "SUCCESS");
    assert.equal(rows[0]!.assetTag, tag);
    assert.equal(rows[0]!.rawData["Asset Tag"], tag);
    assert.deepEqual(
      { ...rows[0]!.note!, message: undefined },
      { supplied: tag, assigned: tag, normalised: tag, outcome: "PRESERVED", reason: null, message: undefined }
    );
    assert.equal(await counterOf(cat.id), 7, "counter created at the preserved sequence");
    assert.equal(await generateAssetTag(cat.id, cat.prefix, YEAR), `${cat.prefix}-${YEAR}-0008`,
      "generation continues above the preserved tag");
  });
});

describe("AT-3 lower-case supplied tag", () => {
  it("is preserved in the normalised upper-case form; the note records both", async () => {
    const cat = await newCategory();
    const supplied = `${cat.prefix.toLowerCase()}-${YEAR}-0001`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, supplied)]);
    assert.deepEqual(codes(preview), []);
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.assetTag, supplied.toUpperCase());
    assert.equal(rows[0]!.note!.supplied, supplied);
    assert.equal(rows[0]!.note!.assigned, supplied.toUpperCase());
    assert.equal(rows[0]!.note!.outcome, "PRESERVED");
    assert.equal(rows[0]!.rawData["Asset Tag"], supplied, "import history keeps the value as uploaded");
  });
});

describe("AT-4 invalid supplied tags are replaced, never silently dropped", () => {
  it("each gets a generated tag, INVALID_FORMAT note and the original in rawData", async () => {
    const cat = await newCategory();
    const bad = [
      "MY-LAPTOP-1",
      `${cat.prefix}${YEAR}-0007`,        // missing separator
      `${cat.prefix}-1999-0001`,          // year below 2000
      `${cat.prefix}-${YEAR}-0000`,       // sequence 0
    ];
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, bad.map((t) => assetRow(cat.name, t)));
    assert.equal(preview.canProceed, true, "invalid tags never block the row");
    for (let i = 0; i < bad.length; i++) assert.deepEqual(codes(preview, i), ["INVALID_ASSET_TAG_FORMAT"]);

    const { outcome, rows } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    const assigned = new Set<string>();
    rows.forEach((r, i) => {
      assert.equal(r.status, "SUCCESS");
      assert.match(r.assetTag!, GENERATED(cat.prefix));
      assert.equal(r.rawData["Asset Tag"], bad[i]);
      assert.equal(r.note!.outcome, "REPLACED");
      assert.equal(r.note!.reason, "INVALID_FORMAT");
      assert.equal(r.note!.supplied, bad[i]);
      assert.equal(r.note!.assigned, r.assetTag);
      assert.ok(r.note!.message.includes(bad[i]!) && r.note!.message.includes(r.assetTag!), r.note!.message);
      assigned.add(r.assetTag!);
    });
    assert.equal(assigned.size, bad.length);
  });
});

describe("AT-5 wrong prefix", () => {
  it("is replaced with PREFIX_MISMATCH", async () => {
    const cat = await newCategory();
    const other = await newCategory();
    const supplied = `${other.prefix}-${YEAR}-0003`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, supplied)]);
    assert.deepEqual(codes(preview), ["ASSET_TAG_PREFIX_MISMATCH"]);
    const { rows } = await run(batchId);
    assert.match(rows[0]!.assetTag!, GENERATED(cat.prefix));
    assert.equal(rows[0]!.note!.reason, "PREFIX_MISMATCH");
    assert.ok(rows[0]!.note!.message.includes(cat.prefix));
    assert.equal(await counterOf(other.id), null, "the other category's counter is untouched");
  });
});

describe("AT-6 tag already used by an existing asset", () => {
  it("is replaced with CONFLICT_EXISTING_ASSET; the existing asset is untouched", async () => {
    const cat = await newCategory();
    const tag = `${cat.prefix}-${YEAR}-0005`;
    const existing = await prisma.asset.create({
      data: { assetTag: tag, name: `${TAG} existing`, categoryId: cat.id },
      select: { id: true },
    });
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    assert.deepEqual(codes(preview), ["ASSET_TAG_CONFLICT"]);
    const { rows } = await run(batchId);
    assert.notEqual(rows[0]!.assetTag, tag);
    assert.match(rows[0]!.assetTag!, GENERATED(cat.prefix));
    assert.equal(rows[0]!.note!.reason, "CONFLICT_EXISTING_ASSET");
    assert.equal((await prisma.asset.findUniqueOrThrow({ where: { id: existing.id } })).assetTag, tag);
    assert.equal(await prisma.asset.count({ where: { assetTag: tag } }), 1);
  });
});

describe("AT-7 the same tag on several rows of one import", () => {
  it("every duplicated row is replaced (DUPLICATE_IN_IMPORT); a unique row is still preserved", async () => {
    const cat = await newCategory();
    const dup = `${cat.prefix}-${YEAR}-0010`;
    const uniq = `${cat.prefix}-${YEAR}-0011`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [
      assetRow(cat.name, dup), assetRow(cat.name, uniq), assetRow(cat.name, dup.toLowerCase()),
    ]);
    assert.ok(codes(preview, 0).includes("ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    assert.ok(codes(preview, 2).includes("ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));
    assert.ok(!codes(preview, 1).includes("ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"));

    const { rows } = await run(batchId);
    assert.equal(rows[1]!.assetTag, uniq);
    assert.equal(rows[1]!.note!.outcome, "PRESERVED");
    for (const i of [0, 2]) {
      assert.equal(rows[i]!.note!.reason, "DUPLICATE_IN_IMPORT");
      assert.notEqual(rows[i]!.assetTag, dup);
    }
    assert.notEqual(rows[0]!.assetTag, rows[2]!.assetTag);
    assert.equal(await prisma.asset.count({ where: { assetTag: dup } }), 0, "nobody silently 'wins' the duplicate");
  });
});

describe("AT-8 sequence counter", () => {
  it("never moves backwards; advances to higher preserved sequences; gaps only warn", async () => {
    const cat = await newCategory();
    await prisma.assetTagSequence.create({ data: { assetCategoryId: cat.id, year: YEAR, lastSequence: 50 } });

    const behind = `${cat.prefix}-${YEAR}-0010`; // below counter
    const equal  = `${cat.prefix}-${YEAR}-0050`; // equal to counter
    const next   = `${cat.prefix}-${YEAR}-0051`; // exactly next
    const ahead  = `${cat.prefix}-${YEAR}-0080`; // gap
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS,
      [behind, equal, next, ahead].map((t) => assetRow(cat.name, t)));
    assert.equal(preview.canProceed, true);
    assert.deepEqual(codes(preview, 0), []);
    assert.deepEqual(codes(preview, 1), []);
    assert.deepEqual(codes(preview, 2), []);
    assert.deepEqual(codes(preview, 3), ["ASSET_TAG_SEQUENCE_GAP"]);
    assert.equal(preview.rows[3]!.issues[0]!.severity, "WARNING");

    const { outcome, rows } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    assert.deepEqual(rows.map((r) => r.assetTag), [behind, equal, next, ahead]);
    assert.ok(rows.every((r) => r.note!.outcome === "PRESERVED"));
    assert.equal(await counterOf(cat.id), 80);
    assert.equal(await generateAssetTag(cat.id, cat.prefix, YEAR), `${cat.prefix}-${YEAR}-0081`);
  });

  it("a lower preserved sequence leaves a higher counter where it is", async () => {
    const cat = await newCategory();
    await prisma.assetTagSequence.create({ data: { assetCategoryId: cat.id, year: YEAR, lastSequence: 500 } });
    const { batchId } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, `${cat.prefix}-${YEAR}-0003`)]);
    await run(batchId);
    assert.equal(await counterOf(cat.id), 500);
  });

  it("a tag for another year advances only that year's counter", async () => {
    const cat = await newCategory();
    await prisma.assetTagSequence.create({ data: { assetCategoryId: cat.id, year: YEAR, lastSequence: 5 } });
    const past = YEAR - 1;
    const tag = `${cat.prefix}-${past}-0042`;
    const { batchId } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.assetTag, tag);
    assert.equal(await counterOf(cat.id, past), 42);
    assert.equal(await counterOf(cat.id, YEAR), 5);
  });
});

describe("AT-9 tag taken between validation and execution", () => {
  it("is replaced, no duplicate is created and the counter change is rolled back", async () => {
    const cat = await newCategory();
    await prisma.assetTagSequence.create({ data: { assetCategoryId: cat.id, year: YEAR, lastSequence: 3 } });
    const tag = `${cat.prefix}-${YEAR}-0900`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    assert.ok(!codes(preview).includes("ASSET_TAG_CONFLICT"));
    // Someone else takes the tag after the preview was produced.
    await prisma.asset.create({ data: { assetTag: tag, name: `${TAG} late`, categoryId: cat.id } });

    const { outcome, rows } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    assert.equal(rows[0]!.status, "SUCCESS");
    assert.equal(rows[0]!.note!.reason, "CONFLICT_EXISTING_ASSET");
    assert.equal(rows[0]!.assetTag, `${cat.prefix}-${YEAR}-0004`, "replacement generated from the untouched counter");
    assert.equal(await prisma.asset.count({ where: { assetTag: tag } }), 1);
    assert.equal(await counterOf(cat.id), 4, "the aborted preservation did not advance the counter to 900");
  });
});

describe("AT-10 concurrency", () => {
  it("two simultaneous imports of the same tag: exactly one asset gets it", async () => {
    const cat = await newCategory();
    const tag = `${cat.prefix}-${YEAR}-0333`;
    const a = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    const b = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, tag)]);
    // Both previews promised preservation: the tag was free when each was validated.
    assert.deepEqual(codes(a.preview), ["ASSET_TAG_SEQUENCE_GAP"]);
    assert.deepEqual(codes(b.preview), ["ASSET_TAG_SEQUENCE_GAP"]);

    const [ra, rb] = await Promise.all([run(a.batchId), run(b.batchId)]);
    assert.equal(ra.outcome.status, "COMPLETED");
    assert.equal(rb.outcome.status, "COMPLETED");
    const notes = [ra.rows[0]!.note!, rb.rows[0]!.note!];
    assert.deepEqual(notes.map((x) => x.outcome).sort(), ["PRESERVED", "REPLACED"]);
    assert.equal(notes.find((x) => x.outcome === "REPLACED")!.reason, "CONFLICT_EXISTING_ASSET");
    assert.equal(await prisma.asset.count({ where: { assetTag: tag } }), 1);
    assert.ok((await counterOf(cat.id))! >= 333);
  });

  it("concurrent preserving and generating imports never produce a duplicate tag", async () => {
    const cat = await newCategory();
    await prisma.assetTagSequence.create({ data: { assetCategoryId: cat.id, year: YEAR, lastSequence: 100 } });
    const preserving = await Promise.all([0, 1, 2].map((k) =>
      stage("serialized_assets", ASSET_HEADERS,
        [1, 2, 3, 4].map((j) => assetRow(cat.name, `${cat.prefix}-${YEAR}-${String(100 + k * 4 + j).padStart(4, "0")}`)))));
    const generating = await stage("serialized_assets", ASSET_HEADERS,
      Array.from({ length: 6 }, () => assetRow(cat.name, "")));

    const results = await Promise.all([...preserving, generating].map((s) => run(s.batchId)));
    for (const r of results) assert.equal(r.outcome.status, "COMPLETED", JSON.stringify(r.outcome));
    const all = results.flatMap((r) => r.rows);
    assert.equal(all.length, 18);
    assert.ok(all.every((r) => r.status === "SUCCESS"));
    const tags = all.map((r) => r.assetTag!);
    assert.equal(new Set(tags).size, tags.length, `duplicate tag issued: ${tags.join(", ")}`);
    // Each supplied tag either kept or reported as replaced — never dropped silently.
    for (const r of results.slice(0, 3).flatMap((x) => x.rows)) {
      assert.ok(r.note, "every supplied tag has a note");
      if (r.note.outcome === "REPLACED") assert.equal(r.note.reason, "CONFLICT_EXISTING_ASSET");
      else assert.equal(r.assetTag, r.note.supplied);
    }
    const maxSeq = Math.max(...tags.map((t) => Number(t.split("-")[2])));
    assert.ok((await counterOf(cat.id))! >= maxSeq, "counter is at or above every issued sequence");
  });
});

describe("AT-11 preservation needs validation's confirmation", () => {
  async function rawBatch(catId: string, tag: string, resolvedData: Record<string, unknown>): Promise<string> {
    const batch = await prisma.importBatch.create({
      data: {
        fileName: `${TAG}.xlsx`, entityType: "serialized_assets", totalRows: 1, status: "PENDING",
        rows: { create: [{ rowNumber: 2, status: "PENDING", resolvedData: resolvedData as object,
          rawData: { "Asset Name *": `${TAG} raw ${n()}`, "Condition *": "NEW", "Asset Tag": tag } }] },
      },
      select: { id: true },
    });
    batchIds.push(batch.id);
    void catId;
    return batch.id;
  }

  it("a batch validated before preservation existed (no decision) → replaced", async () => {
    const cat = await newCategory();
    const tag = `${cat.prefix}-${YEAR}-0020`;
    const { rows } = await run(await rawBatch(cat.id, tag, { categoryId: cat.id }));
    assert.equal(rows[0]!.status, "SUCCESS");
    assert.notEqual(rows[0]!.assetTag, tag);
    assert.equal(rows[0]!.note!.reason, "NOT_CONFIRMED_BY_VALIDATION");
    assert.ok(rows[0]!.note!.message.includes("re-validate"));
  });

  it("a decision naming a different tag is not trusted → replaced", async () => {
    const cat = await newCategory();
    const tag = `${cat.prefix}-${YEAR}-0021`;
    const { rows } = await run(await rawBatch(cat.id, tag,
      { categoryId: cat.id, preservedAssetTag: `${cat.prefix}-${YEAR}-0999` }));
    assert.equal(rows[0]!.note!.reason, "NOT_CONFIRMED_BY_VALIDATION");
    assert.equal(await prisma.asset.count({ where: { assetTag: { in: [tag, `${cat.prefix}-${YEAR}-0999`] } } }), 0);
  });

  it("validation's persisted decision is the normalised tag, or null when replaced", async () => {
    const cat = await newCategory();
    const good = `${cat.prefix}-${YEAR}-0030`;
    const { batchId } = await stage("serialized_assets", ASSET_HEADERS,
      [assetRow(cat.name, good.toLowerCase()), assetRow(cat.name, "nonsense"), assetRow(cat.name, "")]);
    const rd = (await prisma.importRow.findMany({ where: { batchId }, orderBy: { rowNumber: "asc" }, select: { resolvedData: true } }))
      .map((r) => (r.resolvedData as Record<string, unknown>).preservedAssetTag);
    assert.deepEqual(rd, [good, null, null]);
  });
});

describe("AT-12 blank or absent tag", () => {
  it("generates a tag and records no note", async () => {
    const cat = await newCategory();
    const withBlank = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, "")]);
    const absent = await stage("serialized_assets", ["Asset Name *", "Category Name *", "Condition *"],
      [[`${TAG} asset ${n()}`, cat.name, "NEW"]]);
    for (const s of [withBlank, absent]) {
      assert.deepEqual(codes(s.preview), []);
      const { rows } = await run(s.batchId);
      assert.match(rows[0]!.assetTag!, GENERATED(cat.prefix));
      assert.equal(rows[0]!.note, null);
    }
  });
});

describe("AT-13 notes are reported through the import result APIs", () => {
  it("getBatchResult and listBatchRows include executionNotes", async () => {
    const cat = await newCategory();
    const { batchId } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, "BAD TAG")]);
    await run(batchId);
    const result = await getBatchResult(batchId);
    const note = (result.rows[0]!.executionNotes as { assetTag: AssetTagExecutionNote }).assetTag;
    assert.equal(note.reason, "INVALID_FORMAT");
    assert.equal(note.supplied, "BAD TAG");
    const listed = await listBatchRows({ batchId });
    assert.deepEqual(listed.items[0]!.executionNotes, result.rows[0]!.executionNotes);
  });
});

// ===========================================================================
// F-7
// ===========================================================================

const EMP_HEADERS = ["First Name *", "Last Name *", "Email *", "Status"];
const empRow = (status: string): string[] => ["Ama", `Status${n()}`, `${TAG}-${counter}@example.test`, status];

async function employeeOf(batchId: string, i = 0) {
  const r = (await prisma.importRow.findMany({ where: { batchId }, orderBy: { rowNumber: "asc" } }))[i]!;
  return r.createdEntityId ? prisma.employee.findUnique({ where: { id: r.createdEntityId } }) : null;
}

describe("ST-1 every supported status is persisted", () => {
  const supplied = [...Object.values(EmployeeStatus), "terminated", " Inactive "];
  it(`imports ${supplied.join(" / ")}`, async () => {
    const { batchId, preview } = await stage("employees", EMP_HEADERS, supplied.map(empRow));
    assert.equal(preview.canProceed, true, JSON.stringify(preview.rows.map((r) => r.issues)));
    const { outcome } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    for (let i = 0; i < supplied.length; i++) {
      const e = (await employeeOf(batchId, i))!;
      assert.equal(e.status, supplied[i]!.trim().toUpperCase());
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "CREATE_EMPLOYEE", entityId: e.id } });
      assert.equal((audit.newValues as Record<string, unknown>).status, e.status, "status recorded in the audit");
    }
  });
});

describe("ST-2 missing or blank status defaults to ACTIVE", () => {
  it("blank cell", async () => {
    const { batchId } = await stage("employees", EMP_HEADERS, [empRow("")]);
    await run(batchId);
    assert.equal((await employeeOf(batchId))!.status, "ACTIVE");
  });
  it("column absent", async () => {
    const { batchId } = await stage("employees", ["First Name *", "Last Name *", "Email *"],
      [["Ama", `NoCol${n()}`, `${TAG}-${counter}@example.test`]]);
    await run(batchId);
    assert.equal((await employeeOf(batchId))!.status, "ACTIVE");
  });
});

describe("ST-3 unsupported status values", () => {
  const invalid = ["Retired", "ACTIV", "ON LEAVE", "1"];
  it("are row-level validation errors that name the supported values", async () => {
    const { preview } = await stage("employees", EMP_HEADERS, [empRow("ACTIVE"), ...invalid.map(empRow)]);
    assert.equal(preview.canProceed, false);
    assert.equal(preview.rows[0]!.status, "VALID");
    invalid.forEach((v, k) => {
      const row = preview.rows[k + 1]!;
      assert.equal(row.status, "INVALID");
      const issue = row.issues.find((x) => x.code === "INVALID_ENUM")!;
      assert.equal(issue.severity, "ERROR");
      assert.equal(issue.column, "Status");
      assert.equal(issue.value, v);
      for (const s of Object.values(EmployeeStatus)) assert.ok(issue.message.includes(s), issue.message);
    });
  });

  it("execution refuses an unvalidated invalid status and creates nothing", async () => {
    const { batchId } = await stage("employees", EMP_HEADERS, [empRow("Retired")]);
    const { outcome, rows } = await run(batchId); // bypasses the canProceed gate
    assert.equal(outcome.status, "FAILED");
    assert.equal(rows[0]!.createdEntityId, null);
    assert.equal(await prisma.employee.count({ where: { lastName: rows[0]!.rawData["Last Name *"] as string } }), 0);
  });
});

// ===========================================================================
// Owner decisions of 2026-12-15 (second round)
// ===========================================================================

describe("AT-14 imported sequence limit (999,999)", () => {
  it("999,999 is preserved; larger values are replaced with SEQUENCE_TOO_LARGE", async () => {
    const cat = await newCategory();
    const atMax   = `${cat.prefix}-${YEAR}-999999`;
    const over    = `${cat.prefix}-${YEAR}-1000000`;
    const padded  = `${cat.prefix}-${YEAR}-0001000000`;     // normalises to 1000000
    const huge    = `${cat.prefix}-${YEAR}-2147483647`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS,
      [over, padded, huge, atMax].map((t) => assetRow(cat.name, t)));
    assert.equal(preview.canProceed, true, "a too-large tag never blocks the row");
    for (const i of [0, 1, 2]) {
      assert.ok(codes(preview, i).includes("ASSET_TAG_SEQUENCE_TOO_LARGE"), JSON.stringify(codes(preview, i)));
      assert.ok(preview.rows[i]!.issues.find((x) => x.code === "ASSET_TAG_SEQUENCE_TOO_LARGE")!.message.includes("999,999"));
    }
    assert.ok(!codes(preview, 3).includes("ASSET_TAG_SEQUENCE_TOO_LARGE"));

    const { outcome, rows } = await run(batchId);
    assert.equal(outcome.status, "COMPLETED");
    for (const i of [0, 1, 2]) {
      assert.equal(rows[i]!.note!.outcome, "REPLACED");
      assert.equal(rows[i]!.note!.reason, "SEQUENCE_TOO_LARGE");
      assert.ok(rows[i]!.note!.message.includes("999,999"), rows[i]!.note!.message);
      assert.match(rows[i]!.assetTag!, GENERATED(cat.prefix));
      assert.equal(rows[i]!.rawData["Asset Tag"], [over, padded, huge][i]);
    }
    assert.equal(rows[3]!.assetTag, atMax);
    assert.equal(rows[3]!.note!.outcome, "PRESERVED");
    assert.equal(await counterOf(cat.id), 999_999, "counter advanced only by the preserved tag, never past the limit");
  });

  it("execution re-checks the limit even if validation's decision says preserve", async () => {
    const cat = await newCategory();
    const over = `${cat.prefix}-${YEAR}-1000000`;
    const batchId = await rawBatch(over, { categoryId: cat.id, preservedAssetTag: over });
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.note!.reason, "SEQUENCE_TOO_LARGE");
    assert.notEqual(rows[0]!.assetTag, over);
    assert.equal(await counterOf(cat.id), 1, "only the replacement's sequence was allocated");
  });
});

describe("AT-15 asset-tag year (current year or earlier)", () => {
  it("current and earlier years are preserved; a future year is replaced with FUTURE_YEAR", async () => {
    const cat = await newCategory();
    const current = `${cat.prefix}-${YEAR}-0002`;
    const earlier = `${cat.prefix}-${YEAR - 3}-0002`;
    const future  = `${cat.prefix}-${YEAR + 1}-0002`;
    const farFuture = `${cat.prefix}-2099-0001`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS,
      [current, earlier, future, farFuture].map((t) => assetRow(cat.name, t)));
    assert.equal(preview.canProceed, true);
    for (const i of [2, 3]) {
      const issue = preview.rows[i]!.issues.find((x) => x.code === "ASSET_TAG_FUTURE_YEAR")!;
      assert.equal(issue.severity, "WARNING");
      assert.ok(issue.message.includes(String(YEAR)), issue.message);
    }
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.assetTag, current);
    assert.equal(rows[1]!.assetTag, earlier);
    for (const i of [2, 3]) {
      assert.equal(rows[i]!.note!.reason, "FUTURE_YEAR");
      assert.ok(rows[i]!.note!.message.includes("after the current year"), rows[i]!.note!.message);
      assert.match(rows[i]!.assetTag!, GENERATED(cat.prefix));
    }
    assert.equal(await counterOf(cat.id, YEAR + 1), null, "no counter is created for a future year");
    assert.equal(await counterOf(cat.id, 2099), null);
    assert.equal(await counterOf(cat.id, YEAR - 3), 2);
  });

  it("execution re-checks the year even if validation's decision says preserve", async () => {
    const cat = await newCategory();
    const future = `${cat.prefix}-${YEAR + 1}-0005`;
    const { rows } = await run(await rawBatch(future, { categoryId: cat.id, preservedAssetTag: future }));
    assert.equal(rows[0]!.note!.reason, "FUTURE_YEAR");
    assert.equal(await counterOf(cat.id, YEAR + 1), null);
  });
});

describe("AT-16 short and over-padded sequences are normalised", () => {
  it("LAP-YYYY-1 / -001 / -00001 are each preserved as LAP-YYYY-0001, originals kept", async () => {
    for (const pad of ["1", "001", "00001"]) {
      const cat = await newCategory();
      const supplied = `${cat.prefix}-${YEAR}-${pad}`;
      const canonical = `${cat.prefix}-${YEAR}-0001`;
      const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, supplied)]);
      const notice = preview.rows[0]!.issues.find((x) => x.code === "ASSET_TAG_NORMALISED")!;
      assert.equal(notice.severity, "WARNING");
      assert.ok(notice.message.includes(canonical));
      const decision = (await prisma.importRow.findFirstOrThrow({ where: { batchId }, select: { resolvedData: true } }))
        .resolvedData as Record<string, unknown>;
      assert.equal(decision.preservedAssetTag, canonical, "validation persists the standard form");

      const { rows } = await run(batchId);
      assert.equal(rows[0]!.assetTag, canonical, pad);
      assert.equal(rows[0]!.rawData["Asset Tag"], supplied, "rawData keeps the value as uploaded");
      assert.equal(rows[0]!.note!.supplied, supplied, "executionNotes keeps the value as uploaded");
      assert.equal(rows[0]!.note!.normalised, canonical);
      assert.equal(rows[0]!.note!.outcome, "PRESERVED");
      assert.ok(rows[0]!.note!.message.includes("normalised"), rows[0]!.note!.message);
      assert.equal(await counterOf(cat.id), 1);
    }
  });

  it("a normalised tag that matches an existing asset is replaced (CONFLICT_EXISTING_ASSET)", async () => {
    const cat = await newCategory();
    const canonical = `${cat.prefix}-${YEAR}-0005`;
    await prisma.asset.create({ data: { assetTag: canonical, name: `${TAG} existing`, categoryId: cat.id } });
    const supplied = `${cat.prefix}-${YEAR}-5`;
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, supplied)]);
    assert.ok(codes(preview).includes("ASSET_TAG_CONFLICT"));
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.note!.reason, "CONFLICT_EXISTING_ASSET");
    assert.equal(rows[0]!.note!.supplied, supplied);
    assert.equal(rows[0]!.note!.normalised, canonical);
    assert.ok(rows[0]!.note!.message.includes(canonical), rows[0]!.note!.message);
    assert.equal(await prisma.asset.count({ where: { assetTag: { in: [canonical, supplied] } } }), 1);
  });

  it("different spellings of one number in the same import are all replaced (DUPLICATE_IN_IMPORT)", async () => {
    const cat = await newCategory();
    const spellings = [`${cat.prefix}-${YEAR}-7`, `${cat.prefix}-${YEAR}-0007`, `${cat.prefix.toLowerCase()}-${YEAR}-00007`];
    const { batchId, preview } = await stage("serialized_assets", ASSET_HEADERS, spellings.map((t) => assetRow(cat.name, t)));
    for (let i = 0; i < 3; i++) assert.ok(codes(preview, i).includes("ASSET_TAG_WITHIN_WORKBOOK_CONFLICT"), `row ${i}`);
    const { rows } = await run(batchId);
    for (let i = 0; i < 3; i++) {
      assert.equal(rows[i]!.note!.reason, "DUPLICATE_IN_IMPORT");
      assert.equal(rows[i]!.note!.supplied, spellings[i]);
    }
    assert.equal(new Set(rows.map((r) => r.assetTag)).size, 3);
    assert.equal(await prisma.asset.count({ where: { assetTag: `${cat.prefix}-${YEAR}-0007` } }), 0);
  });

  it("a normalised future-dated or too-large tag is still replaced for that reason", async () => {
    const cat = await newCategory();
    const { batchId } = await stage("serialized_assets", ASSET_HEADERS,
      [assetRow(cat.name, `${cat.prefix}-${YEAR + 1}-1`), assetRow(cat.name, `${cat.prefix}-${YEAR}-00001000000`)]);
    const { rows } = await run(batchId);
    assert.equal(rows[0]!.note!.reason, "FUTURE_YEAR");
    assert.equal(rows[1]!.note!.reason, "SEQUENCE_TOO_LARGE");
  });
});

describe("AT-17 concurrency with normalisation", () => {
  it("simultaneous imports of LAP-YYYY-1 and LAP-YYYY-00001 → exactly one asset gets LAP-YYYY-0001", async () => {
    const cat = await newCategory();
    const canonical = `${cat.prefix}-${YEAR}-0001`;
    const a = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, `${cat.prefix}-${YEAR}-1`)]);
    const b = await stage("serialized_assets", ASSET_HEADERS, [assetRow(cat.name, `${cat.prefix}-${YEAR}-00001`)]);
    const [ra, rb] = await Promise.all([run(a.batchId), run(b.batchId)]);
    assert.equal(ra.outcome.status, "COMPLETED");
    assert.equal(rb.outcome.status, "COMPLETED");
    const notes = [ra.rows[0]!.note!, rb.rows[0]!.note!];
    assert.deepEqual(notes.map((x) => x.outcome).sort(), ["PRESERVED", "REPLACED"]);
    assert.equal(notes.find((x) => x.outcome === "REPLACED")!.reason, "CONFLICT_EXISTING_ASSET");
    assert.equal(await prisma.asset.count({ where: { assetTag: canonical } }), 1);
    const tags = [ra.rows[0]!.assetTag, rb.rows[0]!.assetTag];
    assert.equal(new Set(tags).size, 2);
  });

  it("many simultaneous imports mixing spellings, limits and generation never duplicate", async () => {
    const cat = await newCategory();
    const Y = YEAR;
    const batches = await Promise.all([
      [`${cat.prefix}-${Y}-1`, `${cat.prefix}-${Y}-20`, `${cat.prefix}-${Y}-1000000`],
      [`${cat.prefix}-${Y}-0001`, `${cat.prefix}-${Y}-020`, `${cat.prefix}-${Y + 1}-0001`],
      [`${cat.prefix}-${Y}-00001`, `${cat.prefix}-${Y}-0020`, ""],
      ["", "", ""],
    ].map((tags) => stage("serialized_assets", ASSET_HEADERS, tags.map((t) => assetRow(cat.name, t)))));
    const results = await Promise.all(batches.map((b) => run(b.batchId)));
    for (const r of results) assert.equal(r.outcome.status, "COMPLETED");
    const all = results.flatMap((r) => r.rows);
    assert.ok(all.every((r) => r.status === "SUCCESS"));
    const tags = all.map((r) => r.assetTag!);
    assert.equal(new Set(tags).size, tags.length, `duplicate tag issued: ${tags.join(", ")}`);
    assert.equal(tags.filter((t) => t === `${cat.prefix}-${Y}-0001`).length, 1);
    assert.equal(tags.filter((t) => t === `${cat.prefix}-${Y}-0020`).length, 1);
    assert.ok(!tags.some((t) => t.endsWith("-1000000") || t.startsWith(`${cat.prefix}-${Y + 1}-`)));
    assert.equal(await counterOf(cat.id, Y + 1), null);
    const maxSeq = Math.max(...tags.map((t) => Number(t.split("-")[2])));
    assert.ok((await counterOf(cat.id))! >= maxSeq);
  });
});

/** A one-row batch with hand-written resolvedData (simulates a bypassed/tampered decision). */
async function rawBatch(tag: string, resolvedData: Record<string, unknown>): Promise<string> {
  const batch = await prisma.importBatch.create({
    data: {
      fileName: `${TAG}.xlsx`, entityType: "serialized_assets", totalRows: 1, status: "PENDING",
      rows: { create: [{ rowNumber: 2, status: "PENDING", resolvedData: resolvedData as object,
        rawData: { "Asset Name *": `${TAG} raw ${n()}`, "Condition *": "NEW", "Asset Tag": tag } }] },
    },
    select: { id: true },
  });
  batchIds.push(batch.id);
  return batch.id;
}
