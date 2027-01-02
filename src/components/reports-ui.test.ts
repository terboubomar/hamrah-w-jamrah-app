import { describe, expect, it } from "vitest";

import { ticks } from "@/components/charts";
import { readPeriod, writePeriod } from "@/hooks/use-place";
import { presetRange, type Period } from "@/lib/period";
import { financeFigures, type Finance, type Summary } from "@/lib/reports";

const now = Date.parse("2027-01-02T12:00:00+03:00");

describe("the period in the address", () => {
  const custom: Period = {
    preset: null,
    from: "2026-12-01",
    to: "2026-12-10",
    compare: "custom",
    compareFrom: "2026-11-01",
    compareTo: "2026-11-10",
  };
  const named: Period = { preset: "last30", ...presetRange("last30", now), compare: "none" };

  it("comes back as it was written", () => {
    for (const period of [custom, named])
      expect(readPeriod(writePeriod(period), now)).toEqual(period);
  });

  it("falls back to the last seven days when it makes no sense", () => {
    for (const bad of [
      "p=nonsense",
      "from=2026-99-01&to=2026-12-01",
      "from=2026-12-10&to=2026-12-01",
    ])
      expect(readPeriod(new URLSearchParams(bad), now).preset).toBe("last7");
  });
});

it("axis marks start at zero and cover the highest bar", () => {
  for (const top of [0, 1, 7, 99, 1_234, 220_200]) {
    const marks = ticks(top, "count");
    expect(marks[0]).toBe(0);
    expect(marks.at(-1)).toBeGreaterThanOrEqual(top);
    expect(marks.length).toBeLessThanOrEqual(7);
  }
});

describe("bank transfers", () => {
  const from = Date.parse("2026-12-27T06:00:00+03:00");
  const money = { settled: 5000, sync: null } as unknown as Finance;
  const read = (to_at: string, settlements_ok = true): Finance => ({
    ...money,
    sync: { finished_at: to_at, from_at: "2026-12-01T00:00:00Z", to_at, settlements_ok },
  });
  const settled = (f: Finance, running: boolean) =>
    financeFigures({} as Summary, f, { from, to: now }, running).find((x) => x.key === "settled")!;
  const early = "2027-01-01T00:00:00Z";

  it("are known up to the last reading while the period runs, and say so", () => {
    expect(settled(read(early), true)).toMatchObject({ value: 5000, upTo: early });
  });
  it("are not available when a finished period was not read to its end", () => {
    expect(settled(read(early), false).value).toBeNull();
    expect(settled(read("2026-12-20T00:00:00Z"), true).value).toBeNull();
  });
  it("are never shown as zero without a reading or the right to read", () => {
    expect(settled(money, true).value).toBeNull();
    expect(settled(read(early, false), true).value).toBeNull();
  });
});
