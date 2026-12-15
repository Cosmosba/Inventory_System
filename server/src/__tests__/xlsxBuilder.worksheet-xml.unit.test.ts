/**
 * XLSX worksheet XML — regression tests for the "Replaced Part:
 * /xl/worksheets/sheet1.xml part with XML error. Load error. Line 1,
 * column 2027." report on the assets-inventory export (2026-12-15).
 *
 * Root cause: buildSheetXml wrote <dimension> AFTER <sheetData>. CT_Worksheet
 * (ECMA-376 Part 1 §18.3.1.99) is an ordered xsd:sequence in which dimension
 * must precede sheetViews; Excel rejects out-of-order children and discards
 * the worksheet. Column 2027 is the end of that <dimension .../> element.
 *
 * Also covered: characters XML 1.0 forbids (C0 controls, U+FFFE/U+FFFF) and
 * lone surrogates in cell text, which make the part ill-formed in the same way.
 *
 *   XW-1  The original defective worksheet XML (verbatim from the downloaded
 *         file) is detected: well-formed, but <dimension> out of order, and
 *         the offending element ends at line 1, column 2027.
 *   XW-2  The fixed builder, with the real assets-inventory export columns,
 *         emits schema-ordered worksheet children (0 rows and many rows).
 *   XW-3  The whole package is valid: ZIP structure and CRCs, every part
 *         well-formed, content types and relationships resolve.
 *   XW-4  Control characters / literal _xHHHH_ / lone surrogates in cells.
 *   XW-5  Edge cases: >26 columns (AA…), no columns.
 */

import "dotenv/config";
import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { XMLValidator, XMLParser } from "fast-xml-parser";

import prisma from "../config/database.js";
import { buildXlsxBuffer, WORKSHEET_CHILD_ORDER } from "../utils/xlsxBuilder.js";
import { crc32 } from "../utils/crc32.js";
import { getReportDefinition } from "../services/reportingExportService.js";
import { IMPORT_CATEGORIES, buildTemplateBuffer } from "../services/importTemplateService.js";

after(async () => { await prisma.$disconnect(); });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Read every entry of a ZIP via its central directory, verifying CRC-32 and sizes. */
function readZip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, "end-of-central-directory record present");
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  let p = buf.readUInt32LE(eocd + 16);
  assert.equal(p + cdSize, eocd, "central directory ends where EOCD starts");
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50, "central header signature");
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    assert.equal(buf.readUInt32LE(localOff), 0x04034b50, `${name}: local header signature`);
    assert.equal(buf.readUInt32LE(localOff + 14), crc, `${name}: local/central CRC agree`);
    const dataStart = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28);
    const raw = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    assert.equal(data.length, size, `${name}: uncompressed size`);
    assert.equal(crc32(data), crc, `${name}: CRC-32`);
    assert.ok(!out.has(name), `${name}: no duplicate entries`);
    out.set(name, data);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function assertWellFormed(name: string, xml: string): void {
  const r = XMLValidator.validate(xml);
  assert.equal(r, true, `${name} is not well-formed: ${JSON.stringify(r)}`);
  // XML 1.0 Char production: no forbidden code points anywhere in the document.
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/.test(xml), `${name} contains a character XML 1.0 forbids`);
}

/** Top-level children of <worksheet>, in document order, with the column where each ends. */
function worksheetChildren(xml: string): Array<{ name: string; endCol: number }> {
  const body = xml.indexOf(">", xml.indexOf("<worksheet")) + 1;
  const end = xml.lastIndexOf("</worksheet>");
  const out: Array<{ name: string; endCol: number }> = [];
  let i = body;
  while (i < end) {
    assert.equal(xml[i], "<", `unexpected text at column ${i + 1}`);
    const name = /^<([A-Za-z]+)/.exec(xml.slice(i))![1]!;
    const selfClose = xml.indexOf("/>", i);
    const open = xml.indexOf(">", i);
    let stop: number;
    if (selfClose !== -1 && selfClose + 1 === open) stop = open + 1;
    else stop = xml.indexOf(`</${name}>`, i) + name.length + 3;
    out.push({ name, endCol: stop }); // 1-based column of the closing ">"
    i = stop;
  }
  return out;
}

/** First child that breaks the CT_Worksheet sequence, or null. */
function orderViolation(xml: string): { name: string; endCol: number } | null {
  let last = -1;
  for (const c of worksheetChildren(xml)) {
    const idx = (WORKSHEET_CHILD_ORDER as readonly string[]).indexOf(c.name);
    assert.ok(idx >= 0, `<${c.name}> is not a CT_Worksheet child`);
    if (idx <= last) return c; // out of order, or repeated
    last = idx;
  }
  return null;
}

function sheetXml(buf: Buffer): string {
  return readZip(buf).get("xl/worksheets/sheet1.xml")!.toString("utf8");
}

const ASSETS_DEF = getReportDefinition("assets-inventory");
const exportSpec = (rows: Array<Array<string | number>>) => ({
  sheetName: "assets-inventory",
  columns: ASSETS_DEF.columns.map((c) => ({ header: c.header, width: 22 })), // as the export controller does
  exampleRows: rows,
});

/** sheet1.xml exactly as found in the downloaded assets-inventory-20261215.xlsx (headers only). */
const DEFECTIVE_SHEET_XML: string = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?><worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><sheetViews><sheetView workbookViewId=\"0\"><pane ySplit=\"1\" topLeftCell=\"A2\" activePane=\"bottomLeft\" state=\"frozen\"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight=\"15\"/><cols><col min=\"1\" max=\"1\" width=\"22\" customWidth=\"1\"/><col min=\"2\" max=\"2\" width=\"22\" customWidth=\"1\"/><col min=\"3\" max=\"3\" width=\"22\" customWidth=\"1\"/><col min=\"4\" max=\"4\" width=\"22\" customWidth=\"1\"/><col min=\"5\" max=\"5\" width=\"22\" customWidth=\"1\"/><col min=\"6\" max=\"6\" width=\"22\" customWidth=\"1\"/><col min=\"7\" max=\"7\" width=\"22\" customWidth=\"1\"/><col min=\"8\" max=\"8\" width=\"22\" customWidth=\"1\"/><col min=\"9\" max=\"9\" width=\"22\" customWidth=\"1\"/><col min=\"10\" max=\"10\" width=\"22\" customWidth=\"1\"/><col min=\"11\" max=\"11\" width=\"22\" customWidth=\"1\"/><col min=\"12\" max=\"12\" width=\"22\" customWidth=\"1\"/><col min=\"13\" max=\"13\" width=\"22\" customWidth=\"1\"/><col min=\"14\" max=\"14\" width=\"22\" customWidth=\"1\"/><col min=\"15\" max=\"15\" width=\"22\" customWidth=\"1\"/></cols><sheetData><row r=\"1\"><c r=\"A1\" t=\"inlineStr\"><is><t>Asset Tag</t></is></c><c r=\"B1\" t=\"inlineStr\"><is><t>Serial Number</t></is></c><c r=\"C1\" t=\"inlineStr\"><is><t>Name</t></is></c><c r=\"D1\" t=\"inlineStr\"><is><t>Category</t></is></c><c r=\"E1\" t=\"inlineStr\"><is><t>Manufacturer</t></is></c><c r=\"F1\" t=\"inlineStr\"><is><t>Model</t></is></c><c r=\"G1\" t=\"inlineStr\"><is><t>Status</t></is></c><c r=\"H1\" t=\"inlineStr\"><is><t>Condition</t></is></c><c r=\"I1\" t=\"inlineStr\"><is><t>Department</t></is></c><c r=\"J1\" t=\"inlineStr\"><is><t>Location</t></is></c><c r=\"K1\" t=\"inlineStr\"><is><t>Current Assignee</t></is></c><c r=\"L1\" t=\"inlineStr\"><is><t>Purchase Date</t></is></c><c r=\"M1\" t=\"inlineStr\"><is><t>Purchase Cost</t></is></c><c r=\"N1\" t=\"inlineStr\"><is><t>Warranty Expiry</t></is></c><c r=\"O1\" t=\"inlineStr\"><is><t>Registered At</t></is></c></row></sheetData><dimension ref=\"A1:O1\"/></worksheet>";

// ---------------------------------------------------------------------------
// XW-1
// ---------------------------------------------------------------------------

describe("XW-1 the reported defect is reproduced and detected", () => {
  it("the original sheet XML is well-formed — the defect is structural, not a bad character", () => {
    assertWellFormed("original sheet1.xml", DEFECTIVE_SHEET_XML);
  });
  it("its <dimension> follows <sheetData> and ends at line 1, column 2027 (Excel's report)", () => {
    assert.ok(!DEFECTIVE_SHEET_XML.includes("\n"), "single line, as Excel reported");
    const v = orderViolation(DEFECTIVE_SHEET_XML);
    assert.ok(v, "checker must flag the original file");
    assert.equal(v.name, "dimension");
    assert.equal(v.endCol, 2027);
  });
  it("the fixed builder produces the same cells for the same input, in schema order", () => {
    const fixed = sheetXml(buildXlsxBuffer(exportSpec([])));
    assert.equal(orderViolation(fixed), null);
    // Identical content apart from the moved <dimension>.
    const strip = (x: string) => x.replace(/<dimension ref="[^"]*"\/>/, "");
    assert.equal(strip(fixed), strip(DEFECTIVE_SHEET_XML));
    assert.match(fixed, /<dimension ref="A1:O1"\/>/);
  });
});

// ---------------------------------------------------------------------------
// XW-2
// ---------------------------------------------------------------------------

describe("XW-2 worksheet children follow CT_Worksheet order", () => {
  it("assets-inventory export, header only", () => {
    const xml = sheetXml(buildXlsxBuffer(exportSpec([])));
    assertWellFormed("sheet1.xml", xml);
    assert.deepEqual(worksheetChildren(xml).map((c) => c.name),
      ["dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData"]);
  });
  it("assets-inventory export with many rows; dimension covers them", () => {
    const rows = Array.from({ length: 250 }, (_, r) =>
      ASSETS_DEF.columns.map((_c, ci) => (ci % 3 === 0 ? r * 10 + ci : `r${r}c${ci} <&>"'`)));
    const xml = sheetXml(buildXlsxBuffer(exportSpec(rows)));
    assertWellFormed("sheet1.xml", xml);
    assert.equal(orderViolation(xml), null);
    assert.match(xml, /<dimension ref="A1:O251"\/>/);
    assert.equal((xml.match(/<row /g) ?? []).length, 251);
  });
  it("import templates (all categories) are also schema-ordered", () => {
    for (const c of IMPORT_CATEGORIES) {
      const xml = sheetXml(buildTemplateBuffer(c));
      assertWellFormed(`${c} template`, xml);
      assert.equal(orderViolation(xml), null, c);
    }
  });
});

// ---------------------------------------------------------------------------
// XW-3
// ---------------------------------------------------------------------------

describe("XW-3 complete workbook package", () => {
  it("ZIP structure, CRCs, well-formed parts, content types and relationships", () => {
    const parts = readZip(buildXlsxBuffer(exportSpec([["A-1", 2, "x"]])));
    assert.deepEqual([...parts.keys()].sort(), [
      "[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml", "xl/worksheets/sheet1.xml",
    ]);
    for (const [name, data] of parts) assertWellFormed(name, data.toString("utf8"));

    const xp = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
    const ct = xp.parse(parts.get("[Content_Types].xml")!.toString()).Types;
    const overrides = new Map<string, string>(
      [].concat(ct.Override).map((o: Record<string, string>) => [o["@PartName"]!, o["@ContentType"]!]));
    assert.equal(overrides.get("/xl/workbook.xml"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml");
    assert.equal(overrides.get("/xl/worksheets/sheet1.xml"), "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml");
    const defaults = [].concat(ct.Default).map((d: Record<string, string>) => d["@Extension"]);
    assert.ok(defaults.includes("rels") && defaults.includes("xml"));

    const rootRel = xp.parse(parts.get("_rels/.rels")!.toString()).Relationships.Relationship;
    assert.equal(rootRel["@Target"], "xl/workbook.xml");
    assert.ok(parts.has(rootRel["@Target"]));
    const wbRel = xp.parse(parts.get("xl/_rels/workbook.xml.rels")!.toString()).Relationships.Relationship;
    assert.ok(parts.has(`xl/${wbRel["@Target"]}`), "workbook relationship target exists");
    const sheet = xp.parse(parts.get("xl/workbook.xml")!.toString()).workbook.sheets.sheet;
    assert.equal(sheet["@r:id"], wbRel["@Id"], "sheet r:id resolves");
    assert.equal(sheet["@name"], "assets-inventory");
  });
});

// ---------------------------------------------------------------------------
// XW-4
// ---------------------------------------------------------------------------

describe("XW-4 characters XML 1.0 forbids never reach the worksheet", () => {
  it("C0 controls are written as _xHHHH_ (Excel decodes them; no data lost)", () => {
    const xml = sheetXml(buildXlsxBuffer({
      sheetName: "S", columns: [{ header: "Notes" }],
      exampleRows: [["a\u000Bb"], ["nul\u0000end"], ["\u001Fx"], ["\uFFFE"]],
    }));
    assertWellFormed("sheet1.xml", xml);
    assert.ok(xml.includes("<t>a_x000B_b</t>"));
    assert.ok(xml.includes("<t>nul_x0000_end</t>"));
    assert.ok(xml.includes("<t>_x001F_x</t>"));
    assert.ok(xml.includes("<t>_xFFFE_</t>"));
  });
  it("tab, line feed and carriage return are kept as they are", () => {
    const xml = sheetXml(buildXlsxBuffer({ sheetName: "S", columns: [{ header: "N" }], exampleRows: [["a\tb\nc\rd"]] }));
    assertWellFormed("sheet1.xml", xml);
    assert.ok(xml.includes("<t>a\tb\nc\rd</t>"));
  });
  it("a literal _xHHHH_ in the data is escaped so Excel shows it verbatim", () => {
    const xml = sheetXml(buildXlsxBuffer({ sheetName: "S", columns: [{ header: "N" }], exampleRows: [["code _x0041_ here"]] }));
    assert.ok(xml.includes("<t>code _x005F_x0041_ here</t>"));
  });
  it("lone surrogates become U+FFFD; valid pairs (emoji) are kept", () => {
    const xml = sheetXml(buildXlsxBuffer({ sheetName: "S", columns: [{ header: "N" }, { header: "M" }], exampleRows: [["x\uD800y", "ok \uD83D\uDE00"]] }));
    assertWellFormed("sheet1.xml", xml);
    assert.ok(xml.includes("<t>x\uFFFDy</t>"));
    assert.ok(xml.includes("\uD83D\uDE00"));
  });
  it("forbidden characters are removed from attributes (sheet name, headers stay valid)", () => {
    const parts = readZip(buildXlsxBuffer({ sheetName: "Sh\u0001eet", columns: [{ header: "H\u0002d" }], exampleRows: [] }));
    for (const [name, data] of parts) assertWellFormed(name, data.toString("utf8"));
    assert.ok(parts.get("xl/workbook.xml")!.toString().includes('name="Sheet"'));
    assert.ok(parts.get("xl/worksheets/sheet1.xml")!.toString().includes("<t>H_x0002_d</t>"));
  });
  it("formula-like text stays an inline string (export safeguard unchanged)", () => {
    const xml = sheetXml(buildXlsxBuffer(exportSpec([["=HYPERLINK(\"x\")", "+1", "-2", "@SUM(A1)"]])));
    assert.ok(!xml.includes("<f>"));
    assert.ok(xml.includes('<c r="A2" t="inlineStr"><is><t>=HYPERLINK(&quot;x&quot;)</t></is></c>'));
  });
});

// ---------------------------------------------------------------------------
// XW-5
// ---------------------------------------------------------------------------

describe("XW-5 edge cases", () => {
  it("more than 26 columns: references and dimension use AA…", () => {
    const columns = Array.from({ length: 30 }, (_, i) => ({ header: `C${i}` }));
    const xml = sheetXml(buildXlsxBuffer({ sheetName: "S", columns, exampleRows: [columns.map((_, i) => i)] }));
    assertWellFormed("sheet1.xml", xml);
    assert.equal(orderViolation(xml), null);
    assert.match(xml, /<dimension ref="A1:AD2"\/>/);
    assert.ok(xml.includes('<c r="AD2"><v>29</v></c>'));
  });
  it("no columns: no empty <cols> (CT_Cols needs ≥1 <col>) and a valid dimension", () => {
    const xml = sheetXml(buildXlsxBuffer({ sheetName: "S", columns: [], exampleRows: [] }));
    assertWellFormed("sheet1.xml", xml);
    assert.equal(orderViolation(xml), null);
    assert.ok(!xml.includes("<cols>"));
    assert.match(xml, /<dimension ref="A1"\/>/);
  });
});
