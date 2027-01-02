import { toCsv } from "./admin";

// Files that leave the panel: a real Excel workbook, CSV and the printed report, all from one description.
// The workbook is written here because it is a few small XML files in a zip, and a library for it weighs more than the panel.

export type CellType = "text" | "money" | "count" | "rate" | "seconds" | "time" | "date";
export type Value = string | number | null;
/** A value of another type than its column, for a table that mixes riyals and counts. */
export type Typed = { value: Value; type: CellType };
export type Sheet = {
  name: string;
  /** Without one a column is text. Money is in halalas, a rate is 0 to 1, a time is an ISO text. */
  columns: {
    name: string;
    type?: CellType;
    width?: number;
    /** Marks what is not zero. */ flag?: boolean;
  }[];
  rows: (Value | Typed)[][];
  total?: (Value | Typed)[];
  note?: string;
};
export type Workbook = {
  title: string;
  /** File name without its ending. */
  file: string;
  /** Restaurant, period, time zone, filters and so on. */
  facts: [string, string][];
  sheets: Sheet[];
};

const typed = (cell: Value | Typed, type: CellType | undefined): Typed =>
  cell !== null && typeof cell === "object" ? cell : { value: cell, type: type ?? "text" };

const RIYADH = 3 * 60 * 60_000;
/** Days since 1900 on the clock of Riyadh, which is how Excel keeps a time. */
const serial = (time: number) => time / 86_400_000 + 25_569;

/** Exact riyals from halalas, without a floating-point division. */
export const riyals = (halalas: number) => {
  const size = Math.abs(halalas);
  return `${halalas < 0 ? "-" : ""}${Math.floor(size / 100)}.${String(size % 100).padStart(2, "0")}`;
};

const STYLES: Record<CellType, number> = {
  text: 1,
  money: 2,
  count: 3,
  rate: 4,
  seconds: 5,
  time: 6,
  date: 7,
};
const BOLD = 7; // The same formats again, for the line of totals.

// Characters XML does not allow are dropped.
const xml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function column(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function cellXml(cell: Typed, at: string, bold: boolean) {
  const style = STYLES[cell.type] + (bold ? BOLD : 0);
  const { value } = cell;
  if (value === null || value === "") return `<c r="${at}" s="${style}"/>`;
  // Text is stored as text, so nothing a customer typed can run as a formula.
  const text = (s: string) =>
    `<c r="${at}" s="${STYLES.text + (bold ? BOLD : 0)}" t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`;
  const number = (n: number | string) => `<c r="${at}" s="${style}"><v>${n}</v></c>`;
  switch (cell.type) {
    case "text":
      return text(String(value));
    case "money":
      return typeof value === "number" ? number(riyals(value)) : text(value);
    case "seconds":
      return typeof value === "number" ? number(value / 86_400) : text(value);
    case "time":
      return number(serial(Date.parse(String(value)) + RIYADH));
    case "date":
      return number(serial(Date.parse(`${value}T00:00:00Z`)));
    default:
      return typeof value === "number" ? number(value) : text(value);
  }
}

const HEAD = 3;
function sheetXml(sheet: Sheet, book: Workbook, first: boolean) {
  const last = column(sheet.columns.length - 1);
  const end = HEAD + sheet.rows.length;
  const period = book.facts.find(([name]) => name === "الفترة")?.[1] ?? "";
  const line = (row: number, text: string, style: number) =>
    `<row r="${row}"${row === 1 ? ' ht="26" customHeight="1"' : ""}><c r="A${row}" s="${style}" t="inlineStr"><is><t>${xml(text)}</t></is></c></row>`;
  const row = (cells: (Value | Typed)[], at: number, bold = false) =>
    `<row r="${at}">${cells.map((c, i) => cellXml(typed(c, sheet.columns[i]?.type), `${column(i)}${at}`, bold)).join("")}</row>`;
  const head = `<row r="${HEAD}" ht="22" customHeight="1">${sheet.columns
    .map(
      (c, i) =>
        `<c r="${column(i)}${HEAD}" s="17" t="inlineStr"><is><t>${xml(c.name)}</t></is></c>`,
    )
    .join("")}</row>`;
  const flags = sheet.columns
    .flatMap((c, i) => (c.flag && sheet.rows.length ? [column(i)] : []))
    .map(
      (c, i) =>
        `<conditionalFormatting sqref="${c}${HEAD + 1}:${c}${end}"><cfRule type="expression" dxfId="0" priority="${i + 1}"><formula>AND(ISNUMBER(${c}${HEAD + 1}),${c}${HEAD + 1}&lt;&gt;0)</formula></cfRule></conditionalFormatting>`,
    )
    .join("");
  const width: Record<CellType, number> = {
    text: 22,
    money: 16,
    count: 12,
    rate: 12,
    seconds: 14,
    time: 20,
    date: 14,
  };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${end + (sheet.total ? 1 : 0)}"/><sheetViews><sheetView rightToLeft="1" showGridLines="0"${first ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="${HEAD}" topLeftCell="A${HEAD + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/><cols>${sheet.columns
    .map(
      (c, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? width[c.type ?? "text"]}" customWidth="1"/>`,
    )
    .join(
      "",
    )}</cols><sheetData>${line(1, `${book.title}: ${sheet.name}`, 15)}${line(2, [period, sheet.note].filter(Boolean).join(" — "), 16)}${head}${sheet.rows.map((r, i) => row(r, HEAD + 1 + i)).join("")}${sheet.total ? row(sheet.total, end + 1, true) : ""}</sheetData>${sheet.rows.length ? `<autoFilter ref="A${HEAD}:${last}${end}"/>` : ""}${flags}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter></worksheet>`;
}

const MONEY = "#,##0.00;[Red]\\-#,##0.00;0.00";
const formats: [number, string][] = [
  [164, MONEY],
  [165, "#,##0"],
  [166, "0.0%"],
  [167, "[h]:mm:ss"],
  [168, "yyyy\\-mm\\-dd hh:mm"],
  [169, "yyyy\\-mm\\-dd"],
];
// 1–7 the types, 8–14 the same in bold, 15 title, 16 note, 17 heading.
const cellFormats = [0, 164, 165, 166, 167, 168, 169];
const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formats.length}">${formats
  .map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${xml(code)}"/>`)
  .join(
    "",
  )}</numFmts><fonts count="5"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="15"/><color rgb="FF9E1526"/><name val="Arial"/></font><font><sz val="10"/><color rgb="FF636366"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF3A3A3C"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F7"/></patternFill></fill></fills><borders count="3"><border/><border><bottom style="thin"><color rgb="FFE5E5EA"/></bottom></border><border><top style="medium"><color rgb="FF3A3A3C"/></top></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="18"><xf/>${cellFormats
  .map(
    (id) =>
      `<xf numFmtId="${id}" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"${id ? "" : ' wrapText="1" readingOrder="2"'}/></xf>`,
  )
  .join("")}${cellFormats
  .map(
    (id) =>
      `<xf numFmtId="${id}" fontId="1" fillId="3" borderId="2" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>`,
  )
  .join(
    "",
  )}<xf fontId="2" applyFont="1"/><xf fontId="3" applyFont="1"/><xf fontId="4" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf></cellXfs><dxfs count="1"><dxf><font><b/><color rgb="FF8A4B00"/></font><fill><patternFill><bgColor rgb="FFFFF1DC"/></patternFill></fill></dxf></dxfs></styleSheet>`;

const part = (type: string) =>
  `application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml`;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function files(book: Workbook): [string, string][] {
  const n = book.sheets.map((_, i) => i + 1);
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return [
    [
      "[Content_Types].xml",
      `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${part("sheet.main")}"/><Override PartName="/xl/styles.xml" ContentType="${part("styles")}"/>${n.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${part("worksheet")}"/>`).join("")}</Types>`,
    ],
    [
      "_rels/.rels",
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      "xl/workbook.xml",
      `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${book.sheets.map((s, i) => `<sheet name="${xml(s.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${book.sheets
        .map(
          (s, i) =>
            `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${xml(
              s.name
                .replace(/[[\]:*?/\\]/g, " ")
                .slice(0, 31)
                .replace(/'/g, "''"),
            )}'!$${HEAD}:$${HEAD}</definedName>`,
        )
        .join("")}</definedNames></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${n.map((i) => `<Relationship Id="rId${i}" Type="${REL}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${n.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", stylesXml],
    ...book.sheets.map((s, i): [string, string] => [
      `xl/worksheets/sheet${i + 1}.xml`,
      sheetXml(s, book, i === 0),
    ]),
  ];
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const deflate = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(
    await new Response(
      new Response(bytes).body!.pipeThrough(new CompressionStream("deflate-raw")),
    ).arrayBuffer(),
  );

export async function toXlsx(book: Workbook): Promise<Blob> {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  const numbers = (...fields: [size: 2 | 4, value: number][]) => {
    const view = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return new Uint8Array(view.buffer);
  };
  const encode = (text: string) => new Uint8Array(new TextEncoder().encode(text));
  for (const [name, text] of files(book)) {
    const path = encode(name);
    const raw = encode(text);
    const packed = await deflate(raw);
    // Version, UTF-8 names, deflate, 1 January 1980, then the sizes.
    const common: [2 | 4, number][] = [
      [2, 20],
      [2, 0x800],
      [2, 8],
      [2, 0],
      [2, 0x21],
      [4, crc32(raw)],
      [4, packed.length],
      [4, raw.length],
      [2, path.length],
      [2, 0],
    ];
    parts.push(numbers([4, 0x04034b50], ...common), path, packed);
    index.push(
      numbers([4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
      path,
    );
    offset += 30 + path.length + packed.length;
  }
  const size = index.reduce((n, p) => n + p.length, 0);
  const count = index.length / 2;
  const end = numbers(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, size],
    [4, offset],
    [2, 0],
  );
  return new Blob([...parts, ...index, end], { type: part("sheet").replace("+xml", "") });
}

/** What a cell looks like in CSV and on paper. */
export function cellText(cell: Value | Typed, type: CellType | undefined): string {
  const { value, type: kind } = typed(cell, type);
  if (value === null) return "";
  if (typeof value === "number") {
    if (kind === "money") return riyals(value);
    if (kind === "rate") return `${(value * 100).toFixed(1)}%`;
    if (kind === "seconds") {
      const two = (n: number) => String(n).padStart(2, "0");
      const s = Math.round(value);
      return `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
    }
    return String(value);
  }
  if (kind === "time")
    return new Date(Date.parse(value) + RIYADH).toISOString().slice(0, 16).replace("T", " ");
  return value;
}

/** Spaces keep the first zero when Excel opens the file. */
const spaced = (text: string) => text.replace(/^(05\d)(\d{3})(\d{4})$/, "$1 $2 $3");

/** Numbers stay plain numbers, so another program can add them up. */
export function bookCsv(book: Workbook) {
  const plain = (cell: Value | Typed, type: CellType | undefined) => {
    const { value, type: kind } = typed(cell, type);
    if (typeof value === "number" && kind !== "seconds" && kind !== "text")
      return kind === "money" ? Number(riyals(value)) : value;
    return spaced(cellText(cell, type));
  };
  return toCsv([
    [book.title],
    ...book.facts,
    ...book.sheets.flatMap((s) => [
      [],
      [s.name],
      s.columns.map((c) => c.name),
      ...[...s.rows, ...(s.total ? [s.total] : [])].map((r) =>
        r.map((cell, i) => plain(cell, s.columns[i]?.type)),
      ),
    ]),
  ]);
}

export function saveFile(name: string, file: Blob) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  // Safari needs the address a moment longer.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
