import { inflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { bookCsv, riyals, toXlsx, type Workbook } from "./workbook";

const book: Workbook = {
  title: "تقرير المدفوعات",
  file: "x",
  facts: [["الفترة", "10 ديسمبر 2026"]],
  sheets: [
    {
      name: "01 — المدفوعات",
      columns: [
        { name: "العميل" },
        { name: "الجوال" },
        { name: "المبلغ", type: "money", flag: true },
        { name: "النسبة", type: "rate" },
        { name: "الوقت", type: "time" },
        { name: "اليوم", type: "date" },
        { name: "المدة", type: "seconds" },
      ],
      rows: [
        [
          '=cmd|"/c calc"!A1',
          "0501234567",
          123456,
          0.125,
          "2026-12-10T21:30:00Z",
          "2026-12-10",
          90,
        ],
        ["أحمد & <سارة>", "0500000001", -5, null, null, null, null],
      ],
      total: ["المجموع", null, 123451, null, null, null, null],
    },
    { name: "تعريف / المؤشرات", columns: [{ name: "المؤشر" }], rows: [] },
  ],
};

/** Reads the zip by its own index, the way a spreadsheet program does. */
async function unzip(blob: Blob) {
  // jsdom's Blob has no arrayBuffer().
  const bytes = Buffer.from(
    await new Promise<ArrayBuffer>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    }),
  );
  const end = bytes.lastIndexOf(Buffer.from("PK\x05\x06"));
  let at = bytes.readUInt32LE(end + 16);
  const found: Record<string, string> = {};
  for (let i = 0; i < bytes.readUInt16LE(end + 10); i++) {
    const packed = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const name = bytes.toString("utf8", at + 46, at + 46 + nameLength);
    const start = bytes.readUInt32LE(at + 42);
    const body = start + 30 + bytes.readUInt16LE(start + 26);
    found[name] = inflateRawSync(bytes.subarray(body, body + packed)).toString("utf8");
    at += 46 + nameLength;
  }
  return found;
}

describe("workbook", () => {
  it("is a real workbook with numbers as numbers and text as text", async () => {
    const files = await unzip(await toXlsx(book));
    for (const [name, text] of Object.entries(files)) {
      const doc = new DOMParser().parseFromString(text, "application/xml");
      expect([name, doc.querySelector("parsererror")?.textContent]).toEqual([name, undefined]);
    }
    const sheet = new DOMParser().parseFromString(
      files["xl/worksheets/sheet1.xml"]!,
      "application/xml",
    );
    const cell = (at: string) => sheet.querySelector(`c[r="${at}"]`)!;
    expect(cell("A4").getAttribute("t")).toBe("inlineStr");
    expect(cell("A4").textContent).toBe('=cmd|"/c calc"!A1');
    expect(cell("B4").textContent).toBe("0501234567");
    expect(cell("B4").getAttribute("t")).toBe("inlineStr");
    expect(cell("C4").querySelector("v")!.textContent).toBe("1234.56");
    expect(cell("C5").querySelector("v")!.textContent).toBe("-0.05");
    expect(cell("C6").querySelector("v")!.textContent).toBe("1234.51");
    // 21:30 UTC is half past midnight in Riyadh, on day 46367 since 1900.
    expect(Number(cell("E4").textContent)).toBeCloseTo(46367 + 0.5 / 24, 8);
    expect(Number(cell("F4").textContent)).toBe(46366);
    expect(sheet.querySelector("sheetView")!.getAttribute("rightToLeft")).toBe("1");
    expect(sheet.querySelector("pane")!.getAttribute("ySplit")).toBe("3");
    expect(sheet.querySelector("autoFilter")!.getAttribute("ref")).toBe("A3:G5");
    expect(sheet.querySelectorAll("f")).toHaveLength(0);
    expect(sheet.querySelectorAll("conditionalFormatting")).toHaveLength(1);
    const names = [
      ...new DOMParser()
        .parseFromString(files["xl/workbook.xml"]!, "application/xml")
        .querySelectorAll("sheet"),
    ];
    expect(names.map((n) => n.getAttribute("name"))).toEqual([
      "01 — المدفوعات",
      "تعريف   المؤشرات",
    ]);
  });
  it("writes riyals without a floating-point sum", () => {
    expect([0, 5, -5, 100, 123456789].map(riyals)).toEqual([
      "0.00",
      "0.05",
      "-0.05",
      "1.00",
      "1234567.89",
    ]);
  });
  it("writes CSV a program can add up, and cannot be tricked by", () => {
    const csv = bookCsv(book);
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv).toContain("1234.56");
    expect(csv).toContain("050 123 4567");
    expect(csv).toContain("2026-12-11 00:30");
    expect(csv).not.toMatch(/(^|,|")=cmd/m);
  });
});
