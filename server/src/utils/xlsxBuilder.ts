/**
 * xlsx Builder — zero-dependency OOXML spreadsheet generation.
 *
 * Produces minimal but structurally valid .xlsx workbooks using only the
 * Node.js built-in `zlib` module.  The .xlsx format is a ZIP archive
 * (ECMA-376 / ISO 29500) whose entries are XML files.  We generate the
 * smallest valid subset required to produce a single-sheet workbook with
 * typed cells and a frozen header row.
 *
 * Design rationale
 * ----------------
 * Both major Excel parsing/generation libraries available on npm (SheetJS CE
 * and exceljs) carry unresolved high-severity security advisories as of the
 * time this module was written.  Because this application is production-
 * oriented and processes user-supplied files, importing a library with
 * unresolved prototype-pollution or ReDoS vulnerabilities was not acceptable.
 * Node's built-in `zlib.deflateRawSync` provides everything needed to
 * produce valid ZIP entries.
 *
 * Limitations (acceptable for template generation)
 * -------------------------------------------------
 * - Single worksheet only.
 * - Inline strings only (no shared-string table).  Fine for small templates.
 * - No charts, images, pivot tables or formulas.
 * - Date cells are stored as ISO strings (type="str") rather than numeric
 *   date serials, which is simpler and universally readable.
 */

import { deflateRawSync } from "node:zlib";
import { crc32 } from "./crc32.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** A single column definition in the template. */
export interface TemplateColumn {
  /** Column header text shown in row 1. */
  header: string;
  /** Column width hint in character units (Excel default ≈ 8.43). */
  width?: number;
}

/** A complete template specification. */
export interface TemplateSpec {
  /** Display name of the worksheet tab. */
  sheetName: string;
  /** Ordered column definitions. */
  columns: TemplateColumn[];
  /** Optional example data rows.  Each row is an array of cell values aligned
   *  to the columns array.  Values may be strings or numbers. */
  exampleRows?: Array<Array<string | number>>;
}

// ---------------------------------------------------------------------------
// XML helpers
// ---------------------------------------------------------------------------

/**
 * Characters that may not appear in an XML 1.0 document at all, escaped or
 * not: C0 controls other than TAB/LF/CR, U+FFFE and U+FFFF. Writing one makes
 * the part ill-formed and Excel discards the whole worksheet.
 */
const XML_INVALID_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/** Lone UTF-16 surrogates cannot be encoded as UTF-8; replace with U+FFFD. */
const LONE_SURROGATES = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Escape a string for safe inclusion in XML attribute or element content. */
function xmlEsc(value: string): string {
  return value
    .replace(LONE_SURROGATES, "\uFFFD")
    .replace(XML_INVALID_CHARS, "")       // attributes have no escape form for these
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Escape cell text (ST_Xstring). Characters XML 1.0 forbids are written with
 * the OOXML escape _xHHHH_, which Excel decodes back to the original
 * character, so no data is lost. A literal "_xHHHH_" already in the text has
 * its underscore escaped as _x005F_ so Excel does not decode it.
 */
function xmlCellText(value: string): string {
  const encoded = value
    .replace(LONE_SURROGATES, "\uFFFD")
    .replace(/_(x[0-9A-Fa-f]{4}_)/g, "_x005F_$1")
    .replace(XML_INVALID_CHARS, (ch) => `_x${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}_`);
  return xmlEsc(encoded);
}

/** Build an inline-string cell: <c r="A1" t="inlineStr"><is><t>…</t></is></c> */
function strCell(ref: string, value: string): string {
  return `<c r="${xmlEsc(ref)}" t="inlineStr"><is><t>${xmlCellText(value)}</t></is></c>`;
}

/** Build a numeric cell: <c r="A1"><v>…</v></c> */
function numCell(ref: string, value: number): string {
  return `<c r="${xmlEsc(ref)}"><v>${value}</v></c>`;
}

/** Convert a 0-based column index to an Excel column letter (A, B, …, Z, AA, …). */
export function colLetter(index: number): string {
  let name = "";
  let n = index;
  do {
    name = String.fromCharCode(65 + (n % 26)) + name;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return name;
}

/** Build a cell reference string, e.g. row=1, col=0 → "A1". */
function cellRef(rowIndex: number, colIndex: number): string {
  return `${colLetter(colIndex)}${rowIndex + 1}`;
}

// ---------------------------------------------------------------------------
// Sheet XML
// ---------------------------------------------------------------------------

/**
 * Child elements of <worksheet>, in the order required by ECMA-376 Part 1
 * §18.3.1.99 (CT_Worksheet is an xsd:sequence). Excel rejects a worksheet
 * whose children are out of this order ("Replaced Part: /xl/worksheets/
 * sheet1.xml part with XML error") and drops its contents. Sheet XML is
 * always serialised through this list, so a part can never be emitted out of
 * place again.
 */
export const WORKSHEET_CHILD_ORDER = [
  "sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData",
  "sheetCalcPr", "sheetProtection", "protectedRanges", "scenarios", "autoFilter",
  "sortState", "dataConsolidate", "customSheetViews", "mergeCells", "phoneticPr",
  "conditionalFormatting", "dataValidations", "hyperlinks", "printOptions",
  "pageMargins", "pageSetup", "headerFooter", "rowBreaks", "colBreaks",
  "customProperties", "cellWatches", "ignoredErrors", "smartTags", "drawing",
  "legacyDrawing", "legacyDrawingHF", "drawingHF", "picture", "oleObjects",
  "controls", "webPublishItems", "tableParts", "extLst",
] as const;

type WorksheetChild = (typeof WORKSHEET_CHILD_ORDER)[number];

function buildSheetXml(spec: TemplateSpec): string {
  const rows: string[] = [];
  const totalRows = 1 + (spec.exampleRows?.length ?? 0);

  // Column widths
  const colDefs = spec.columns
    .map((c, i) => {
      const w = c.width ?? 20;
      const n = i + 1;
      return `<col min="${n}" max="${n}" width="${w}" customWidth="1"/>`;
    })
    .join("");

  // Header row (row index 0 → spreadsheet row 1)
  const headerCells = spec.columns
    .map((c, ci) => strCell(cellRef(0, ci), c.header))
    .join("");
  rows.push(`<row r="1">${headerCells}</row>`);

  // Example rows
  if (spec.exampleRows) {
    spec.exampleRows.forEach((rowData, ri) => {
      const rowNum = ri + 2; // row index 1 → spreadsheet row 2
      const cells = rowData
        .slice(0, spec.columns.length)
        .map((v, ci) => {
          const ref = cellRef(ri + 1, ci);
          return typeof v === "number" ? numCell(ref, v) : strCell(ref, String(v));
        })
        .join("");
      rows.push(`<row r="${rowNum}">${cells}</row>`);
    });
  }

  const dimension = spec.columns.length > 0
    ? `A1:${colLetter(spec.columns.length - 1)}${totalRows}`
    : "A1";

  const parts: Partial<Record<WorksheetChild, string>> = {
    dimension:     `<dimension ref="${xmlEsc(dimension)}"/>`,
    sheetViews:    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`,
    sheetFormatPr: `<sheetFormatPr defaultRowHeight="15"/>`,
    // CT_Cols requires at least one <col>; omit the element when there are none.
    ...(colDefs !== "" ? { cols: `<cols>${colDefs}</cols>` } : {}),
    sheetData:     `<sheetData>${rows.join("")}</sheetData>`,
  };

  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"`,
    ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`,
    ...WORKSHEET_CHILD_ORDER.map((name) => parts[name] ?? ""),
    `</worksheet>`,
  ].join("");
}

// ---------------------------------------------------------------------------
// ZIP construction
// ---------------------------------------------------------------------------

interface ZipEntry {
  name: string;
  data: Buffer;
}

/**
 * Build a minimal ZIP archive containing the given entries.
 * Uses deflate compression for all entries.
 */
function buildZip(entries: ZipEntry[]): Buffer {
  const localHeaders: Buffer[] = [];
  const centralHeaders: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, "utf8");
    const compressed = deflateRawSync(entry.data, { level: 6 });
    const crc = crc32(entry.data);
    const uncompSize = entry.data.length;
    const compSize = compressed.length;

    // Local file header (signature 0x04034b50)
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);  // signature
    local.writeUInt16LE(20, 4);           // version needed: 2.0
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(8, 8);            // method: deflate
    local.writeUInt16LE(0, 10);           // mod time
    local.writeUInt16LE(0, 12);           // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compSize, 18);
    local.writeUInt32LE(uncompSize, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);           // extra length
    nameBytes.copy(local, 30);

    // Central directory header (signature 0x02014b50)
    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0); // signature
    central.writeUInt16LE(20, 4);          // version made by
    central.writeUInt16LE(20, 6);          // version needed
    central.writeUInt16LE(0, 8);           // flags
    central.writeUInt16LE(8, 10);          // method: deflate
    central.writeUInt16LE(0, 12);          // mod time
    central.writeUInt16LE(0, 14);          // mod date
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compSize, 20);
    central.writeUInt32LE(uncompSize, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);          // extra length
    central.writeUInt16LE(0, 32);          // comment length
    central.writeUInt16LE(0, 34);          // disk start
    central.writeUInt16LE(0, 36);          // internal attrs
    central.writeUInt32LE(0, 38);          // external attrs
    central.writeUInt32LE(offset, 42);     // local header offset
    nameBytes.copy(central, 46);

    localHeaders.push(local, compressed);
    centralHeaders.push(central);
    offset += local.length + compSize;
  }

  const centralStart = offset;
  const centralSize = centralHeaders.reduce((s, b) => s + b.length, 0);

  // End-of-central-directory record (signature 0x06054b50)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);                        // disk number
  eocd.writeUInt16LE(0, 6);                        // disk with central dir
  eocd.writeUInt16LE(entries.length, 8);           // entries on disk
  eocd.writeUInt16LE(entries.length, 10);          // total entries
  eocd.writeUInt32LE(centralSize, 12);             // central dir size
  eocd.writeUInt32LE(centralStart, 16);            // central dir offset
  eocd.writeUInt16LE(0, 20);                       // comment length

  return Buffer.concat([...localHeaders, ...centralHeaders, eocd]);
}

// ---------------------------------------------------------------------------
// OOXML file stubs
// ---------------------------------------------------------------------------

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

const ROOT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

function buildWorkbookXml(sheetName: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;
}

const WORKBOOK_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build a .xlsx workbook buffer from a TemplateSpec.
 *
 * Returns a Buffer suitable for streaming directly in an HTTP response or
 * writing to disk.  No temp files are created.
 */
export function buildXlsxBuffer(spec: TemplateSpec): Buffer {
  const sheetXml = buildSheetXml(spec);

  const entries: ZipEntry[] = [
    { name: "[Content_Types].xml",         data: Buffer.from(CONTENT_TYPES_XML, "utf8") },
    { name: "_rels/.rels",                 data: Buffer.from(ROOT_RELS_XML, "utf8") },
    { name: "xl/workbook.xml",             data: Buffer.from(buildWorkbookXml(spec.sheetName), "utf8") },
    { name: "xl/_rels/workbook.xml.rels",  data: Buffer.from(WORKBOOK_RELS_XML, "utf8") },
    { name: "xl/worksheets/sheet1.xml",    data: Buffer.from(sheetXml, "utf8") },
  ];

  return buildZip(entries);
}
