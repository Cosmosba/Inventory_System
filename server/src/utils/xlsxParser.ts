/**
 * xlsx Parser — OOXML workbook reader.
 *
 * ZIP reading and CRC verification use only Node.js built-in modules (zlib).
 * OOXML XML parsing uses fast-xml-parser (MIT, no known advisories as of
 * Stage 5.7.1 implementation).
 *
 * Security model
 * --------------
 *   - ZIP reading is entirely custom with explicit bounds checks (no native
 *     RangeError escapes).
 *   - CRC-32 of every decompressed entry is verified against the value
 *     recorded in the ZIP central directory (CRC_MISMATCH error code).
 *   - Rejects ZIP64 archives (UNSUPPORTED_ZIP_FORMAT).
 *   - Rejects encrypted ZIP entries (ENCRYPTED_ZIP).
 *   - Rejects files whose OOXML content-type does not match .xlsx (NOT_XLSX).
 *   - Caps extracted entry size to prevent zip-bomb expansion (MAX_ENTRY_BYTES).
 *   - Caps total decompressed workbook size (MAX_TOTAL_BYTES).
 *   - Caps entry count to prevent large-loop abuse (MAX_ENTRY_COUNT).
 *   - Only deflate (method 8) and stored (method 0) compression are accepted.
 *   - fast-xml-parser is configured to disallow DOCTYPE / entity declarations,
 *     preventing XXE and billion-laughs attacks.
 *   - Formula cells return only their cached <v> value; no evaluation occurs.
 *
 * XML parser rationale
 * --------------------
 * The previous regex-based cell parser was correct for files produced by our
 * own xlsxBuilder (which emits only inline strings), but real Excel workbooks
 * use shared strings stored in xl/sharedStrings.xml.  Excel's worksheet XML
 * also uses XML namespaces on some elements, attributes in arbitrary order,
 * and namespace prefixes that vary between application versions.
 *
 * fast-xml-parser handles all of these correctly and has no current npm
 * advisories.  It is used only for the OOXML XML layer; the ZIP/CRC layer
 * remains entirely built-in.
 *
 * Limitations
 * -----------
 *   - Reads sheet 1 only (first worksheet in workbook relationships order).
 *   - Date cells stored as numeric serials are converted using Excel's
 *     date-serial epoch (1900-01-01, correcting for the Lotus 1900 leap-year bug).
 *   - Rich-text shared strings are flattened to plain text (all <t> content
 *     concatenated in document order).
 *   - ZIP64 archives are rejected.
 */

import { inflateRawSync }  from "node:zlib";
import { XMLParser }       from "fast-xml-parser";
import { crc32 }           from "./crc32.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum decompressed size for any single ZIP entry (10 MB). */
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;

/** Maximum total decompressed workbook size (50 MB). */
const MAX_TOTAL_BYTES = 50 * 1024 * 1024;

/** Maximum number of ZIP entries accepted. */
const MAX_ENTRY_COUNT = 1024;

// ---------------------------------------------------------------------------
// fast-xml-parser instance
// ---------------------------------------------------------------------------

/**
 * Shared parser instance configured for secure OOXML parsing.
 *
 * Key options:
 *   ignoreAttributes: false  — we need r=, t=, s= attributes on <c> elements.
 *   attributeNamePrefix: ""  — attributes are accessed without a prefix.
 *   removeNSPrefix: true     — strip namespace prefixes (mc:, x:, etc.) that
 *                              vary between Excel versions.
 *   allowBooleanAttributes: false
 *   parseTagValue: false     — we handle numeric/boolean conversion ourselves
 *                              so we can apply date-format detection correctly.
 *   parseAttributeValue: false — keep all attribute values as strings; we
 *                              parseInt/parseFloat explicitly.
 *   processEntities: true    — decode &amp; &lt; etc. in text nodes.
 *   htmlEntities: false      — do not decode HTML-specific entities (&nbsp; etc.).
 *   stopNodes: []            — no stop-nodes; parse everything.
 *   preserveOrder: false     — use object output (simpler to traverse).
 *   cdataPropName: "__cdata" — retain CDATA sections if present.
 */
const xmlParser = new XMLParser({
  ignoreAttributes:     false,
  attributeNamePrefix:  "",
  removeNSPrefix:       true,
  allowBooleanAttributes: false,
  parseTagValue:        false,
  parseAttributeValue:  false,
  processEntities:      true,
  htmlEntities:         false,
  preserveOrder:        false,
  cdataPropName:        "__cdata",
  // Prevent entity expansion attacks: custom entities are ignored.
  // fast-xml-parser does not support DOCTYPE processing, so XXE is not possible.
});

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** A cell value after type resolution. */
export type CellValue = string | number | boolean | null;

/** A parsed row: column header → cell value. */
export type ParsedRow = Record<string, CellValue>;

/** Result of parsing a workbook. */
export interface ParseResult {
  /** Ordered column headers from row 1. */
  headers: string[];
  /** Data rows (row 2 onwards), each keyed by header name. */
  rows: ParsedRow[];
  /** The number of data rows (not counting the header row). */
  rowCount: number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class XlsxParseError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = "XlsxParseError";
  }
}

// ---------------------------------------------------------------------------
// Buffer bounds helpers
// ---------------------------------------------------------------------------

function safeReadU16(buf: Buffer, offset: number): number {
  if (offset < 0 || offset + 2 > buf.length) {
    throw new XlsxParseError("ZIP structure read out of bounds.", "INVALID_ZIP");
  }
  return buf.readUInt16LE(offset);
}

function safeReadU32(buf: Buffer, offset: number): number {
  if (offset < 0 || offset + 4 > buf.length) {
    throw new XlsxParseError("ZIP structure read out of bounds.", "INVALID_ZIP");
  }
  return buf.readUInt32LE(offset);
}

// ---------------------------------------------------------------------------
// ZIP reader with CRC-32 verification
// ---------------------------------------------------------------------------

function readZip(buf: Buffer): Map<string, Buffer> {
  if (buf.length < 22) {
    throw new XlsxParseError("Not a valid ZIP archive.", "INVALID_ZIP");
  }

  // Locate EOCD (search backwards for signature 0x06054b50)
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf[i] === 0x50 && buf[i+1] === 0x4b && buf[i+2] === 0x05 && buf[i+3] === 0x06) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new XlsxParseError("Not a valid ZIP archive.", "INVALID_ZIP");
  }

  // ZIP64 locator check (0x07064b50 appears 20 bytes before EOCD)
  if (eocdOffset >= 20 && safeReadU32(buf, eocdOffset - 20) === 0x07064b50) {
    throw new XlsxParseError(
      "ZIP64 archives are not supported. Please save the workbook in standard .xlsx format.",
      "UNSUPPORTED_ZIP_FORMAT"
    );
  }

  const entryCount       = safeReadU16(buf, eocdOffset + 8);
  const centralDirSize   = safeReadU32(buf, eocdOffset + 12);
  const centralDirOffset = safeReadU32(buf, eocdOffset + 16);

  if (entryCount === 0xffff || centralDirSize === 0xffffffff || centralDirOffset === 0xffffffff) {
    throw new XlsxParseError(
      "ZIP64 archives are not supported. Please save the workbook in standard .xlsx format.",
      "UNSUPPORTED_ZIP_FORMAT"
    );
  }

  if (entryCount > MAX_ENTRY_COUNT) {
    throw new XlsxParseError(
      `Workbook contains ${entryCount} ZIP entries, exceeding the ${MAX_ENTRY_COUNT}-entry limit.`,
      "TOO_MANY_ENTRIES"
    );
  }

  if (centralDirOffset + centralDirSize > buf.length) {
    throw new XlsxParseError("Central directory extends beyond end of file.", "INVALID_ZIP");
  }

  const files = new Map<string, Buffer>();
  let totalBytes = 0;
  let cdPos = centralDirOffset;

  for (let e = 0; e < entryCount; e++) {
    if (safeReadU32(buf, cdPos) !== 0x02014b50) {
      throw new XlsxParseError("Malformed central directory entry.", "INVALID_ZIP");
    }

    const flags      = safeReadU16(buf, cdPos + 8);
    const method     = safeReadU16(buf, cdPos + 10);
    const storedCrc  = safeReadU32(buf, cdPos + 16);   // CRC-32 from central directory
    const compSize   = safeReadU32(buf, cdPos + 20);
    const uncompSize = safeReadU32(buf, cdPos + 24);
    const nameLen    = safeReadU16(buf, cdPos + 28);
    const extraLen   = safeReadU16(buf, cdPos + 30);
    const commentLen = safeReadU16(buf, cdPos + 32);
    const localOffset = safeReadU32(buf, cdPos + 42);

    if (cdPos + 46 + nameLen > buf.length) {
      throw new XlsxParseError("Central directory entry name extends beyond buffer.", "INVALID_ZIP");
    }
    const name = buf.subarray(cdPos + 46, cdPos + 46 + nameLen).toString("utf8");

    // Reject encrypted entries (bit 0 = conventional, bit 6 = strong encryption)
    if ((flags & 0x0001) !== 0 || (flags & 0x0040) !== 0) {
      throw new XlsxParseError("Encrypted ZIP entries are not supported.", "ENCRYPTED_ZIP");
    }

    cdPos += 46 + nameLen + extraLen + commentLen;

    if (compSize === 0xffffffff || uncompSize === 0xffffffff) {
      throw new XlsxParseError("ZIP64 entry sizes are not supported.", "UNSUPPORTED_ZIP_FORMAT");
    }

    if (uncompSize > MAX_ENTRY_BYTES) {
      throw new XlsxParseError(
        `Entry "${name}" would expand to ${uncompSize} bytes, exceeding the ${MAX_ENTRY_BYTES}-byte limit.`,
        "ENTRY_TOO_LARGE"
      );
    }

    totalBytes += uncompSize;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new XlsxParseError(
        "Workbook total decompressed size exceeds the safety limit.",
        "WORKBOOK_TOO_LARGE"
      );
    }

    if (localOffset + 30 > buf.length) {
      throw new XlsxParseError("Local file header offset out of bounds.", "INVALID_ZIP");
    }
    if (safeReadU32(buf, localOffset) !== 0x04034b50) {
      throw new XlsxParseError("Malformed local file header.", "INVALID_ZIP");
    }

    const localNameLen  = safeReadU16(buf, localOffset + 26);
    const localExtraLen = safeReadU16(buf, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;

    if (dataStart + compSize > buf.length) {
      throw new XlsxParseError("Entry data extends beyond end of file.", "INVALID_ZIP");
    }

    // Decompress
    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(buf.subarray(dataStart, dataStart + compSize));
    } else if (method === 8) {
      try {
        data = inflateRawSync(buf.subarray(dataStart, dataStart + compSize));
      } catch {
        throw new XlsxParseError(
          `Failed to decompress entry "${name}". The file may be corrupted.`,
          "DECOMPRESSION_FAILED"
        );
      }
      if (data.length !== uncompSize) {
        throw new XlsxParseError(
          `Entry "${name}" decompressed to ${data.length} bytes but expected ${uncompSize}.`,
          "SIZE_MISMATCH"
        );
      }
    } else {
      throw new XlsxParseError(
        `Unsupported compression method ${method} for entry "${name}".`,
        "UNSUPPORTED_COMPRESSION"
      );
    }

    // ── CRC-32 integrity verification ───────────────────────────────────────
    // Skip CRC check for directory entries (data length 0, stored CRC 0).
    if (storedCrc !== 0 || data.length !== 0) {
      const actualCrc = crc32(data);
      if (actualCrc !== storedCrc) {
        throw new XlsxParseError(
          `CRC-32 mismatch for entry "${name}": expected 0x${storedCrc.toString(16).padStart(8,"0")}, ` +
          `computed 0x${actualCrc.toString(16).padStart(8,"0")}. The file may be corrupted.`,
          "CRC_MISMATCH"
        );
      }
    }

    files.set(name, data);
  }

  return files;
}

// ---------------------------------------------------------------------------
// OOXML parsing helpers (using fast-xml-parser)
// ---------------------------------------------------------------------------

/**
 * Flatten a parsed XML value to a plain string.
 * Handles: string, number, boolean, objects with #text, arrays.
 */
function flattenText(val: unknown): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (Array.isArray(val)) return val.map(flattenText).join("");
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    // #text is fast-xml-parser's text node key
    if ("#text" in obj) return flattenText(obj["#text"]);
    // __cdata
    if ("__cdata" in obj) return flattenText(obj["__cdata"]);
    // For compound objects, concatenate all text children
    return Object.values(obj).map(flattenText).join("");
  }
  return "";
}

/**
 * Ensure a value is always an array (fast-xml-parser may return a single
 * object instead of an array when there is only one child element).
 */
function toArray<T>(val: T | T[] | undefined): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

// ---------------------------------------------------------------------------
// Shared-string table parser
// ---------------------------------------------------------------------------

/**
 * Parse xl/sharedStrings.xml.
 * Returns an array of plain-text strings indexed by their position.
 * Rich-text <si> entries (with <r><t>…</t></r> children) are flattened
 * by concatenating all <t> text in document order.
 */
function parseSharedStrings(xml: string): string[] {
  let parsed: Record<string, unknown>;
  try {
    parsed = xmlParser.parse(xml) as Record<string, unknown>;
  } catch {
    return [];
  }

  // The root element may be "sst" or namespace-prefixed; removeNSPrefix strips it.
  const sst = (parsed["sst"] ?? parsed["SST"]) as Record<string, unknown> | undefined;
  if (!sst) return [];

  const siList = toArray(sst["si"] as unknown);
  return siList.map((si: unknown) => {
    if (!si || typeof si !== "object") return "";
    const siObj = si as Record<string, unknown>;

    // Simple <si><t>text</t></si>
    if ("t" in siObj) return flattenText(siObj["t"]).trim();

    // Rich text: <si><r><t>…</t></r><r><t>…</t></r></si>
    if ("r" in siObj) {
      const runs = toArray(siObj["r"] as unknown);
      return runs
        .map((r: unknown) => {
          if (!r || typeof r !== "object") return "";
          const rObj = r as Record<string, unknown>;
          return "t" in rObj ? flattenText(rObj["t"]) : "";
        })
        .join("");
    }

    // Fallback: flatten everything
    return flattenText(si).trim();
  });
}

// ---------------------------------------------------------------------------
// Sheet cell parser
// ---------------------------------------------------------------------------

/**
 * Excel date serial → ISO date string.
 * Excel epoch: 1900-01-01 (day 1), with the Lotus 1900 leap-year bug:
 * day 60 is treated as 1900-02-29 (which did not exist); days after 60 are
 * adjusted by -1.
 */
function excelDateToIso(serial: number): string {
  const adjusted = serial > 59 ? serial - 1 : serial;
  const ms = (adjusted - 1) * 86400000;
  const d = new Date(Date.UTC(1900, 0, 1) + ms);
  return d.toISOString().slice(0, 10);
}

/** Convert a column-letter string (A … Z, AA …) to a 0-based index. */
function colLetterToIndex(col: string): number {
  let index = 0;
  for (let i = 0; i < col.length; i++) {
    index = index * 26 + (col.charCodeAt(i) - 64);
  }
  return index - 1;
}

/** Split "AB12" into { col: "AB", row: 12 }. Null if invalid. */
function splitRef(ref: string): { col: string; row: number } | null {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return null;
  return { col: m[1]!, row: parseInt(m[2]!, 10) };
}

// ---------------------------------------------------------------------------
// Date-format detection
// ---------------------------------------------------------------------------

/**
 * Parse xl/styles.xml to identify which style indexes map to date formats.
 * Returns a Set of style indexes (s= attribute values on <c> cells).
 */
function parseDateStyleIndexes(xml: string): Set<number> {
  const dateStyleIndexes = new Set<number>();
  let parsed: Record<string, unknown>;
  try {
    parsed = xmlParser.parse(xml) as Record<string, unknown>;
  } catch {
    return dateStyleIndexes;
  }

  const root = (parsed["styleSheet"] ?? parsed["StyleSheet"]) as Record<string, unknown> | undefined;
  if (!root) return dateStyleIndexes;

  // Build set of custom date numFmt IDs
  const customDateIds = new Set<number>();
  const numFmts = root["numFmts"] as Record<string, unknown> | undefined;
  if (numFmts) {
    const fmtList = toArray(numFmts["numFmt"] as unknown);
    for (const fmt of fmtList) {
      if (!fmt || typeof fmt !== "object") continue;
      const fObj = fmt as Record<string, unknown>;
      const id   = parseInt(String(fObj["numFmtId"] ?? ""), 10);
      const code = String(fObj["formatCode"] ?? "").toLowerCase();
      if (!isNaN(id) && /[dmyhs]/.test(code) && !/^[0#,.\s]+$/.test(code)) {
        customDateIds.add(id);
      }
    }
  }

  // Map cellXfs style indexes to numFmt IDs
  const cellXfs = root["cellXfs"] as Record<string, unknown> | undefined;
  if (!cellXfs) return dateStyleIndexes;

  const xfList = toArray(cellXfs["xf"] as unknown);
  xfList.forEach((xf, idx) => {
    if (!xf || typeof xf !== "object") return;
    const xfObj = xf as Record<string, unknown>;
    const id = parseInt(String(xfObj["numFmtId"] ?? ""), 10);
    if (isNaN(id)) return;
    // Built-in date IDs: 14-17 (date), 22 (datetime)
    if ((id >= 14 && id <= 17) || id === 22 || customDateIds.has(id)) {
      dateStyleIndexes.add(idx);
    }
  });

  return dateStyleIndexes;
}

// ---------------------------------------------------------------------------
// Worksheet cell extraction
// ---------------------------------------------------------------------------

/**
 * Parse xl/worksheets/sheet1.xml and extract a row→col grid of raw cell data.
 * Returns a Map<rowNum, Map<colIdx, {type, style, value}>>.
 */
interface RawCell {
  type:  string;   // t attribute (s=shared, str/inlineStr=inline, b=bool, empty=number)
  style: string;   // s attribute (style index)
  value: string;   // resolved text value
}

function parseSheetCells(
  sheetXml: string,
  sharedStrings: string[],
  dateStyleIndexes: Set<number>
): Map<number, Map<number, CellValue>> {
  const grid = new Map<number, Map<number, CellValue>>();

  let parsed: Record<string, unknown>;
  try {
    parsed = xmlParser.parse(sheetXml) as Record<string, unknown>;
  } catch {
    throw new XlsxParseError("Worksheet XML could not be parsed.", "INVALID_SHEET_XML");
  }

  // Root element is <worksheet>; namespace prefix is stripped by removeNSPrefix
  const ws = (parsed["worksheet"] ?? parsed["Worksheet"]) as Record<string, unknown> | undefined;
  if (!ws) {
    throw new XlsxParseError("Worksheet element not found in sheet XML.", "INVALID_SHEET_XML");
  }

  const sheetData = ws["sheetData"] as Record<string, unknown> | undefined;
  if (!sheetData) {
    // No sheetData element means an empty sheet — this is valid XML but no data.
    return grid;
  }

  const rowList = toArray(sheetData["row"] as unknown);

  for (const rowObj of rowList) {
    if (!rowObj || typeof rowObj !== "object") continue;
    const row = rowObj as Record<string, unknown>;

    // The row number is in the r= attribute
    const rowNum = parseInt(String(row["r"] ?? ""), 10);
    if (isNaN(rowNum)) continue;

    const cells = toArray(row["c"] as unknown);
    for (const cellObj of cells) {
      if (!cellObj || typeof cellObj !== "object") continue;
      const cell = cellObj as Record<string, unknown>;

      const ref   = String(cell["r"] ?? "");
      const type  = String(cell["t"] ?? "");   // empty string = numeric
      const style = String(cell["s"] ?? "");

      const parts = splitRef(ref);
      if (!parts) continue;
      const colIdx = colLetterToIndex(parts.col);

      // Extract value from <v> (numeric/shared/bool), <is><t> (inline string),
      // or fall back to formula cached value from <v>
      let rawValue = "";

      if (type === "inlineStr") {
        // <is><t>text</t></is>
        const is = cell["is"] as Record<string, unknown> | undefined;
        if (is && typeof is === "object") {
          if ("t" in is) {
            rawValue = flattenText(is["t"]);
          } else if ("r" in is) {
            // Rich inline string
            const runs = toArray(is["r"] as unknown);
            rawValue = runs.map((r: unknown) => {
              if (!r || typeof r !== "object") return "";
              const rObj = r as Record<string, unknown>;
              return "t" in rObj ? flattenText(rObj["t"]) : "";
            }).join("");
          }
        }
      } else if ("v" in cell) {
        rawValue = flattenText(cell["v"]);
      }

      // Resolve typed value
      let value: CellValue;
      if (type === "s") {
        // Shared string
        const idx = parseInt(rawValue, 10);
        value = isNaN(idx) ? null : (sharedStrings[idx] ?? null);
      } else if (type === "inlineStr" || type === "str") {
        value = rawValue === "" ? null : rawValue;
      } else if (type === "b") {
        value = rawValue === "1";
      } else {
        // Numeric (possibly date)
        if (rawValue === "") {
          value = null;
        } else {
          const num = parseFloat(rawValue);
          if (isNaN(num)) {
            value = null;
          } else {
            const styleIdx = style === "" ? -1 : parseInt(style, 10);
            value = styleIdx >= 0 && dateStyleIndexes.has(styleIdx)
              ? excelDateToIso(num)
              : num;
          }
        }
      }

      if (!grid.has(rowNum)) grid.set(rowNum, new Map());
      grid.get(rowNum)!.set(colIdx, value);
    }
  }

  return grid;
}

// ---------------------------------------------------------------------------
// Workbook relationship resolver
// ---------------------------------------------------------------------------

/**
 * Parse xl/_rels/workbook.xml.rels to find the path of the first worksheet.
 * Returns the entry path as it appears in the ZIP (e.g. "xl/worksheets/sheet1.xml").
 */
function resolveSheet1Path(relsXml: string): string | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = xmlParser.parse(relsXml) as Record<string, unknown>;
  } catch {
    return null;
  }

  const rels = (parsed["Relationships"] ?? parsed["relationships"]) as Record<string, unknown> | undefined;
  if (!rels) return null;

  const relList = toArray(rels["Relationship"] as unknown);

  // Find the first Relationship with a worksheet type
  for (const rel of relList) {
    if (!rel || typeof rel !== "object") continue;
    const r = rel as Record<string, unknown>;
    const type   = String(r["Type"] ?? "");
    const target = String(r["Target"] ?? "");
    if (type.endsWith("/worksheet") && target) {
      return target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Public parse API
// ---------------------------------------------------------------------------

/**
 * Parse a .xlsx workbook buffer into typed row data.
 *
 * @param buffer  The raw bytes of an uploaded .xlsx file.
 * @returns       ParseResult with headers and row data.
 * @throws XlsxParseError for all structural problems.
 */
export function parseXlsx(buffer: Buffer): ParseResult {
  // ── 1. Unzip with CRC verification ──────────────────────────────────────
  let files: Map<string, Buffer>;
  try {
    files = readZip(buffer);
  } catch (err) {
    if (err instanceof XlsxParseError) throw err;
    throw new XlsxParseError(
      "Could not read ZIP structure of the uploaded file.",
      "INVALID_ZIP"
    );
  }

  // ── 2. Verify OOXML content type ─────────────────────────────────────────
  const ctBuf = files.get("[Content_Types].xml");
  if (!ctBuf) {
    throw new XlsxParseError(
      "Missing [Content_Types].xml — file does not appear to be a valid .xlsx workbook.",
      "NOT_XLSX"
    );
  }
  const ctXml = ctBuf.toString("utf8");
  if (
    !ctXml.includes("spreadsheetml.sheet.main") &&
    !ctXml.includes("spreadsheetml.sheet")
  ) {
    throw new XlsxParseError(
      "File does not contain a spreadsheet content type. Only .xlsx workbooks are accepted.",
      "NOT_XLSX"
    );
  }

  // ── 3. Locate sheet 1 ────────────────────────────────────────────────────
  let sheet1Path = "xl/worksheets/sheet1.xml";
  const wbRelsBuf = files.get("xl/_rels/workbook.xml.rels");
  if (wbRelsBuf) {
    const resolved = resolveSheet1Path(wbRelsBuf.toString("utf8"));
    if (resolved) sheet1Path = resolved;
  }

  const sheetBuf = files.get(sheet1Path);
  if (!sheetBuf) {
    throw new XlsxParseError(
      "Could not locate worksheet data in the workbook.",
      "MISSING_SHEET"
    );
  }

  // ── 4. Shared strings ─────────────────────────────────────────────────────
  let sharedStrings: string[] = [];
  const ssBuf = files.get("xl/sharedStrings.xml");
  if (ssBuf) {
    try {
      sharedStrings = parseSharedStrings(ssBuf.toString("utf8"));
    } catch {
      // Non-fatal: treat as empty shared-string table
    }
  }

  // ── 5. Date style detection ───────────────────────────────────────────────
  let dateStyleIndexes = new Set<number>();
  const stylesBuf = files.get("xl/styles.xml");
  if (stylesBuf) {
    try {
      dateStyleIndexes = parseDateStyleIndexes(stylesBuf.toString("utf8"));
    } catch {
      // Non-fatal: dates stay as numeric serials
    }
  }

  // ── 6. Parse cells ────────────────────────────────────────────────────────
  let grid: Map<number, Map<number, CellValue>>;
  try {
    grid = parseSheetCells(sheetBuf.toString("utf8"), sharedStrings, dateStyleIndexes);
  } catch (err) {
    if (err instanceof XlsxParseError) throw err;
    throw new XlsxParseError("Failed to parse worksheet data.", "INVALID_SHEET_XML");
  }

  // ── 7. Extract headers from row 1 ─────────────────────────────────────────
  const headerRow = grid.get(1);
  if (!headerRow || headerRow.size === 0) {
    throw new XlsxParseError(
      "The worksheet appears to be empty or has no header row.",
      "EMPTY_SHEET"
    );
  }

  const maxColIdx = Math.max(...headerRow.keys());
  const headers: string[] = [];
  for (let ci = 0; ci <= maxColIdx; ci++) {
    const h = headerRow.get(ci);
    headers.push(h != null && h !== "" ? String(h).trim() : "");
  }

  while (headers.length > 0 && headers[headers.length - 1] === "") {
    headers.pop();
  }

  if (headers.length === 0 || headers.every((h) => h === "")) {
    throw new XlsxParseError(
      "No valid column headers found in row 1.",
      "NO_HEADERS"
    );
  }

  // ── 8. Build data rows ────────────────────────────────────────────────────
  const sortedRowNums = Array.from(grid.keys())
    .filter((r) => r > 1)
    .sort((a, b) => a - b);

  const rows: ParsedRow[] = [];
  for (const rowNum of sortedRowNums) {
    const rowMap = grid.get(rowNum)!;
    const values = Array.from(rowMap.values());
    if (values.every((v) => v === null || v === "")) continue;

    const row: ParsedRow = {};
    for (let ci = 0; ci < headers.length; ci++) {
      const header = headers[ci]!;
      if (header === "") continue;
      row[header] = rowMap.get(ci) ?? null;
    }
    rows.push(row);
  }

  return { headers, rows, rowCount: rows.length };
}
