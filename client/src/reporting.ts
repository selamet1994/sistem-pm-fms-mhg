// Format tanggal/angka Indonesia dan generator file pelaporan
// (Excel .xlsx asli, PDF unduh langsung, CSV) yang rapi: identitas laporan, lebar kolom,
// word-wrap, dan sel kosong ditandai "-" agar tidak bergeser.

export function fmtDate(key?: string): string {
  if (!key) return "-";
  const datePart = key.slice(0, 10);
  const d = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== datePart) return "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export function fmtDateTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
}
export function monthLabel(monthKey: string): string {
  const d = new Date(`${monthKey}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return monthKey;
  return d.toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });
}
/** Angka format Indonesia: pemisah ribuan titik, desimal koma. */
export function fmtNum(value: number, maxDigits = 1): string {
  if (!Number.isFinite(value)) return "-";
  return value.toLocaleString("id-ID", { minimumFractionDigits: 0, maximumFractionDigits: maxDigits });
}
export function fmtPct(value: number): string {
  return `${fmtNum(value, 1)}%`;
}
export function escHtml(v: unknown): string {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
/** Gabung bagian teks yang terisi saja, tanpa pemisah menggantung. */
export function joinParts(parts: (string | null | undefined)[], sep = " · "): string {
  const filled = parts.map((p) => (p ?? "").trim()).filter((p) => p && p !== "-");
  return filled.length ? filled.join(sep) : "-";
}
/** Lokasi peralatan tanpa pengulangan (mis. gedung = ruang, lantai terulang di ruang). */
export function locationOf(eq: { building?: string; floor?: string; room?: string } | null | undefined): string {
  if (!eq) return "-";
  const building = (eq.building ?? "").trim();
  const floor = (eq.floor ?? "").trim();
  let room = (eq.room ?? "").trim();
  if (floor && room.toLowerCase().startsWith(`${floor.toLowerCase()} `)) room = room.slice(floor.length).trim();
  const parts: string[] = [];
  for (const part of [building, floor, room]) {
    if (!part) continue;
    // Lantai yang sudah tertulis di gedung/ruang tidak diulang:
    // "Gedung Utama Lt 5" + "Lt 5" + "Ruang AHU" -> tanpa "Lt 5 Lt 5".
    if (part === floor && building.toLowerCase().includes(floor.toLowerCase())) continue;
    if (parts.some((p) => p.toLowerCase() === part.toLowerCase())) continue;
    if (parts.some((p) => p.toLowerCase().includes(part.toLowerCase()))) continue;
    parts.push(part);
  }
  return parts.length ? parts.join(" ") : "-";
}

export function download(name: string, content: string, mime = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

type Cell = string | number | null | undefined;
function cellText(v: Cell): string {
  if (v === null || v === undefined || v === "") return "-";
  return String(v);
}

/** CSV titik-koma (terbuka rapi di Excel Indonesia). Meta identitas opsional di atas header. */
export function csvOf(headers: string[], rows: Cell[][], meta?: [string, string][]): string {
  // Cegah formula injection: sel teks diawali = + @ (atau - bukan angka) diberi apostrof.
  const safe = (v: Cell) => {
    const t = cellText(v);
    return /^[=+@]/.test(t) || (/^-/.test(t) && t !== "-" && Number.isNaN(Number(t.replace(",", ".")))) ? `'${t}` : t;
  };
  const esc = (v: Cell) => `"${safe(v).replace(/"/g, '""')}"`;
  const lines: string[] = [];
  if (meta?.length) {
    for (const [label, value] of meta) lines.push([esc(label), esc(value)].join(";"));
    lines.push("");
  }
  lines.push(headers.map(esc).join(";"));
  for (const r of rows) lines.push(r.map(esc).join(";"));
  return "\uFEFF" + lines.join("\r\n");
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (CRC_TABLE[(crc ^ b) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
/** ZIP tanpa kompresi (stored) untuk paket XLSX. */
function zipStore(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true);
    local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true); local.setUint32(22, f.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, f.data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(12, 0x21, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, f.data.length, true); cen.setUint32(24, f.data.length, true);
    cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const centralSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[],
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
function colName(index: number): string {
  let n = index + 1; let name = "";
  while (n > 0) { const r = (n - 1) % 26; name = String.fromCharCode(65 + r) + name; n = Math.floor((n - 1) / 26); }
  return name;
}

/**
 * Excel .xlsx asli siap lapor: judul + identitas ter-merge selebar tabel,
 * lebar kolom mengikuti isi, header membeku dan berulang saat cetak,
 * wrap text, fit-to-page (landscape untuk tabel lebar), sel kosong "-".
 */
export function xlsxOf(title: string, headers: string[], rows: Cell[][], meta: string[] = []): Blob {
  const enc = new TextEncoder();
  const widths = headers.map((h, i) => {
    const longest = Math.max(h.length, ...rows.map((r) => cellText(r[i]).length));
    return Math.min(44, Math.max(13, longest + 2));
  });
  const metaLines = [...meta, `Dicetak ${fmtDateTime(new Date().toISOString())} WIB · Sistem PM FMS MHG v2026.12.17-4 · © 2026 Selamet Efendi MHKN`];
  const headerRow = metaLines.length + 3;
  const lastCol = colName(headers.length - 1);
  const landscape = headers.length > 7;
  const cell = (row: number, col: number, value: Cell, style: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? `<c r="${colName(col)}${row}" s="6"><v>${value}</v></c>`
      : `<c r="${colName(col)}${row}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${escHtml(cellText(value))}</t></is></c>`;
  const sheetRows: string[] = [
    `<row r="1" ht="24" customHeight="1">${cell(1, 0, title, 1)}</row>`,
    ...metaLines.map((m, i) => `<row r="${i + 2}">${cell(i + 2, 0, m, 2)}</row>`),
    `<row r="${headerRow - 1}" ht="6" customHeight="1"></row>`,
    `<row r="${headerRow}" ht="32" customHeight="1">${headers.map((h, i) => cell(headerRow, i, h, 3)).join("")}</row>`,
  ];
  if (rows.length) {
    rows.forEach((r, ri) => {
      sheetRows.push(`<row r="${headerRow + 1 + ri}">${headers.map((_, ci) => cell(headerRow + 1 + ri, ci, r[ci], ri % 2 ? 5 : 4)).join("")}</row>`);
    });
  } else {
    sheetRows.push(`<row r="${headerRow + 1}">${cell(headerRow + 1, 0, "Tidak ada data pada filter ini.", 2)}</row>`);
  }
  const merges = [
    `A1:${lastCol}1`,
    ...metaLines.map((_, i) => `A${i + 2}:${lastCol}${i + 2}`),
    ...(rows.length ? [] : [`A${headerRow + 1}:${lastCol}${headerRow + 1}`]),
  ];
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${headerRow + 1}" sqref="A${headerRow + 1}"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${sheetRows.join("")}</sheetData>
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>
<pageSetup paperSize="9" orientation="${landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>
<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<printOptions horizontalCentered="1"/>
<headerFooter><oddFooter><C>&amp;P / &amp;N</C></oddFooter></headerFooter>
</worksheet>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="15"/><color rgb="FF0A2F52"/><name val="Calibri"/></font>
<font><sz val="10"/><color rgb="FF5B6B7D"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0B2239"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F6FA"/></patternFill></fill></fills>
<borders count="2"><border/><border>
<left style="thin"><color rgb="FFB8C4D0"/></left><right style="thin"><color rgb="FFB8C4D0"/></right>
<top style="thin"><color rgb="FFB8C4D0"/></top><bottom style="thin"><color rgb="FFB8C4D0"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyNumberFormat="1"><alignment vertical="top" horizontal="right"/></xf>
</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Laporan" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Laporan!$${headerRow}:$${headerRow}</definedName></definedNames>
</workbook>`;
  return zipStore([
    { name: "[Content_Types].xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`) },
    { name: "_rels/.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`) },
    { name: "xl/workbook.xml", data: enc.encode(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(sheet) },
    { name: "xl/styles.xml", data: enc.encode(styles) },
  ]);
}
export function downloadXlsx(name: string, title: string, headers: string[], rows: Cell[][], meta: string[] = []) {
  const url = URL.createObjectURL(xlsxOf(title, headers, rows, meta));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function pdfText(s: string): string {
  return s
    .replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/[—–]/g, "-")
    .replace(/·/g, "|").replace(/→/g, "->").replace(/©/g, "(c)")
    .replace(/°C/g, "C").replace(/°/g, " derajat")
    .replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, "-");
}
/** Word-wrap per kata; token sangat panjang dipotong aman dengan indentasi lanjutan. */
export function wrapLine(line: string, maxChars: number): string[] {
  if (!line.trim()) return [""];
  const out: string[] = [];
  let current = "";
  for (const word of line.split(/\s+/)) {
    let token = word;
    while (token.length > maxChars - 4) {
      if (current) { out.push(current); current = ""; }
      out.push(token.slice(0, maxChars - 4));
      token = token.slice(maxChars - 4);
    }
    if (!current) current = token;
    else if (current.length + 1 + token.length <= maxChars) current += ` ${token}`;
    else { out.push(current); current = `    ${token}`; }
  }
  if (current) out.push(current);
  return out;
}

/**
 * PDF A4 buatan sendiri: portrait untuk kartu, landscape untuk laporan lebar.
 * Header judul + waktu cetak + nomor halaman di setiap halaman.
 */
export function pdfOf(title: string, lines: string[], opts: { landscape?: boolean; subtitle?: string } = {}): Blob {
  const landscape = !!opts.landscape;
  const pageW = landscape ? 842 : 595;
  const pageH = landscape ? 595 : 842;
  const maxChars = landscape ? 132 : 92;
  const perPage = landscape ? 30 : 42;
  const wrapped = lines.flatMap((l) => wrapLine(l, maxChars));
  const pages: string[][] = [];
  for (let i = 0; i < wrapped.length; i += perPage) pages.push(wrapped.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  const titleSize = title.length > (landscape ? 88 : 60) ? 12 : 15;
  const titleLines = wrapLine(title, landscape ? 104 : 68).slice(0, 2);
  const subtitleLines = wrapLine(opts.subtitle ?? "Sistem PM FMS MHG", landscape ? 150 : 104).slice(0, 2);
  const printed = fmtDateTime(new Date().toISOString());
  let objects = "";
  const offsets: number[] = [];
  const add = (body: string) => { offsets.push(objects.length + 9); objects += body; };
  const pageIds = pages.map((_, i) => 4 + i * 2);
  add(`1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n`);
  add(`2 0 obj<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(" ")}]/Count ${pages.length}>>endobj\n`);
  add(`3 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n`);
  pages.forEach((pageLines, i) => {
    const contentId = 5 + i * 2;
    const top = pageH - 42;
    const ruleY = top - 8 - titleLines.length * (titleSize + 3) - subtitleLines.length * 11;
    const stream = [
      ...titleLines.map((l, j) => `BT /F1 ${titleSize} Tf 42 ${top - j * (titleSize + 3)} Td (${pdfText(l)}) Tj ET`),
      ...subtitleLines.map((l, j) => `BT /F1 8 Tf 42 ${top - titleLines.length * (titleSize + 3) - j * 11} Td (${pdfText(l)}${j === subtitleLines.length - 1 ? ` - dicetak ${pdfText(printed)} WIB - halaman ${i + 1}/${pages.length}` : ""}) Tj ET`),
      `0.72 0.59 0.36 RG 1.2 w 42 ${ruleY} m ${pageW - 42} ${ruleY} l S`,
      ...pageLines.map((l, j) => `BT /F1 9.5 Tf 42 ${ruleY - 20 - j * 15} Td (${pdfText(l)}) Tj ET`),
      `BT /F1 8 Tf 42 30 Td ((c) 2026 Selamet Efendi MHKN - v2026.12.17-4) Tj ET`,
    ].join("\n");
    add(`${pageIds[i]} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pageW} ${pageH}]/Resources<</Font<</F1 3 0 R>>>>/Contents ${contentId} 0 R>>endobj\n`);
    add(`${contentId} 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n`);
  });
  const xrefAt = objects.length + 9;
  const count = offsets.length + 1;
  let xref = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, "0")} 00000 n \n`;
  return new Blob([`%PDF-1.4\n${objects}${xref}trailer<</Size ${count}/Root 1 0 R>>\nstartxref\n${xrefAt}\n%%EOF`], { type: "application/pdf" });
}
export function downloadPdf(name: string, title: string, lines: string[], opts: { landscape?: boolean; subtitle?: string } = {}) {
  const url = URL.createObjectURL(pdfOf(title, lines, opts));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
