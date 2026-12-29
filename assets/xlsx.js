"use strict";
/* Builds a real Excel file (.xlsx) in the browser, without a library.
   Excel can damage a CSV when saving it (Arabic becomes "????"); an .xlsx keeps the text, phone numbers and layout. */
const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

// ZIP container, files stored without compression. files: [[name, text]]
function zipStore(files) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
  const u16 = n => [n & 255, n >>> 8 & 255], u32 = n => [...u16(n & 0xFFFF), ...u16(n >>> 16)];
  const parts = [], dir = []; let at = 0, dirLen = 0;
  for (const [name, text] of files) {
    const nm = new TextEncoder().encode(name), data = new TextEncoder().encode(text);
    // version, UTF-8 names, stored, 1980-01-01, crc, sizes, name length, no extra field
    const meta = [...u16(20), ...u16(0x800), ...u16(0), ...u16(0), ...u16(33), ...u32(crc(data)), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0)];
    const head = [0x50, 0x4B, 3, 4, ...meta, ...nm];
    const entry = [0x50, 0x4B, 1, 2, ...u16(20), ...meta, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...nm];
    parts.push(new Uint8Array(head), data); dir.push(new Uint8Array(entry));
    at += head.length + data.length; dirLen += entry.length;
  }
  const end = new Uint8Array([0x50, 0x4B, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(dirLen), ...u32(at), 0, 0]);
  const all = [...parts, ...dir, end], out = new Uint8Array(at + dirLen + end.length);
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}

// rows: array of arrays, the first row is the header. Returns the bytes of the file.
function xlsxFile(rows) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = "http://schemas.openxmlformats.org/", MAIN = NS + "spreadsheetml/2006/main", REL = NS + "officeDocument/2006/relationships";
  const MAX = 32767, CUT = "… (النص كامل في ملف JSON)"; // Excel's limit for one cell
  const xml = s => (s.length > MAX ? s.slice(0, MAX - CUT.length) + CUT : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const colName = i => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const cell = (v, r, c) => {
    const s = csvText(v), ref = colName(c) + (r + 1);
    if (!s) return "";
    // counts and hours are numbers; phones, long numbers and everything else stay exactly as typed
    if (r && s.length <= 11 && /^\d+(\.\d+)?$/.test(s) && String(Number(s)) === s) return `<c r="${ref}"><v>${s}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${r ? "" : ' s="1"'}><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
  };
  const n = rows[0].length;
  const width = c => Math.min(45, Math.max(c ? 14 : 6, ...rows.slice(1, 200).map(r => csvText(r[c]).length + 3)));
  const sheet = X + `<worksheet xmlns="${MAIN}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>` +
    rows[0].map((h, c) => `<col min="${c + 1}" max="${c + 1}" width="${width(c)}" customWidth="1"/>`).join("") + "</cols><sheetData>" +
    rows.map((row, r) => `<row r="${r + 1}"${r ? "" : ' ht="62" customHeight="1"'}>${row.map((v, c) => cell(v, r, c)).join("")}</row>`).join("") +
    `</sheetData><autoFilter ref="A1:${colName(n - 1)}${rows.length}"/></worksheet>`;
  return zipStore([
    ["[Content_Types].xml", X + `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${XLSX_TYPE}.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", X + `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", X + `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="البيانات" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", X + `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", X + `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet]
  ]);
}
