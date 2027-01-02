import { describe, expect, it } from "vitest";

import {
  addMonths,
  businessDate,
  periodInput,
  presetRange,
  presets,
  resolve,
  weekdayCounts,
  type Period,
  type Preset,
} from "./period";
import {
  alerts,
  change,
  insights,
  metrics,
  peaks,
  percentName,
  periodNotes,
  progress,
  show,
  stepsFor,
  targetFor,
  targetRange,
  type AlertData,
  type Cell,
  type Finance,
  type Summary,
  type Target,
} from "./reports";

// Saturday 2 January 2027, 12:00 in Riyadh.
const now = Date.parse("2027-01-02T12:00:00+03:00");
const riyadh = (t: string) => Date.parse(`${t}+03:00`);
const of = (preset: Preset, compare: Period["compare"] = "previous"): Period => ({
  preset,
  ...presetRange(preset, now),
  compare,
});
const custom = (from: string, to: string, compare: Period["compare"] = "previous"): Period => ({
  preset: null,
  from,
  to,
  compare,
});

describe("periods", () => {
  it("names the day by 6:00 in Riyadh, on any device", () => {
    expect(businessDate(riyadh("2027-01-01T05:59:59"))).toBe("2026-12-31");
    expect(businessDate(riyadh("2027-01-01T06:00:00"))).toBe("2027-01-01");
    expect(businessDate(riyadh("2024-03-01T02:00:00"))).toBe("2024-02-29");
  });
  it("finds each ready period", () => {
    const expected: Record<Preset, [string, string]> = {
      today: ["2027-01-02", "2027-01-02"],
      yesterday: ["2027-01-01", "2027-01-01"],
      last7: ["2026-12-27", "2027-01-02"],
      last14: ["2026-12-20", "2027-01-02"],
      last30: ["2026-12-04", "2027-01-02"],
      week: ["2026-12-27", "2027-01-02"],
      lastWeek: ["2026-12-20", "2026-12-26"],
      month: ["2027-01-01", "2027-01-02"],
      lastMonth: ["2026-12-01", "2026-12-31"],
      quarter: ["2027-01-01", "2027-01-02"],
      lastQuarter: ["2026-10-01", "2026-12-31"],
      year: ["2027-01-01", "2027-01-02"],
    };
    for (const preset of Object.keys(presets) as Preset[]) {
      const { from, to } = presetRange(preset, now);
      expect([preset, from, to]).toEqual([preset, ...expected[preset]]);
    }
  });
  it("compares a running period with the same elapsed part", () => {
    const r = resolve(of("month"), now);
    expect(r.running).toBe(true);
    expect(r.span).toEqual({ from: riyadh("2027-01-01T06:00"), to: now });
    expect(r.before!.range).toEqual({ from: "2026-12-01", to: "2026-12-02" });
    expect(r.before!.span).toEqual({
      from: riyadh("2026-12-01T06:00"),
      to: riyadh("2026-12-02T12:00"),
    });
    expect(r.before!.cut).toBe(true);
    expect(periodNotes(r, null)).toHaveLength(2);
  });
  it("compares whole months of different lengths, and says so", () => {
    const march = resolve(custom("2026-03-01", "2026-03-31", "month"), now);
    expect(march.before!.range).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(march.before!.cut).toBe(false);
    expect(periodNotes(march, null)).toEqual(["عدد الأيام مختلف: 31 مقابل 28 في المقارنة."]);
    const feb = resolve(custom("2024-02-01", "2024-02-29", "year"), now);
    expect(feb.before!.range).toEqual({ from: "2023-02-01", to: "2023-02-28" });
    expect(addMonths("2024-03-31", -1)).toBe("2024-02-29");
    expect(addMonths("2027-01-31", -2)).toBe("2026-11-30");
  });
  it("takes a comparison of one's own, and none", () => {
    const own = {
      ...custom("2026-12-10", "2026-12-12", "custom"),
      compareFrom: "2026-11-01",
      compareTo: "2026-11-03",
    };
    expect(resolve(own, now).before!.range).toEqual({ from: "2026-11-01", to: "2026-11-03" });
    expect(resolve(custom("2026-12-10", "2026-12-12", "none"), now).before).toBeNull();
    expect(resolve(custom("2026-12-10", "2026-12-12"), now).before!.range).toEqual({
      from: "2026-12-07",
      to: "2026-12-09",
    });
    expect(resolve(custom("2026-12-10", "2026-12-12", "week"), now).before!.range).toEqual({
      from: "2026-12-03",
      to: "2026-12-05",
    });
  });
  it("refuses dates that do not exist, a wrong order and more than two years", () => {
    const ok = (p: unknown) => periodInput.safeParse(p).success;
    expect(ok(custom("2024-02-29", "2024-02-29"))).toBe(true);
    expect(ok(custom("2023-02-29", "2023-03-01"))).toBe(false);
    expect(ok(custom("2026-12-12", "2026-12-10"))).toBe(false);
    expect(ok(custom("2024-01-01", "2026-12-10"))).toBe(false);
    expect(ok(custom("2026-12-10", "2026-12-10", "custom"))).toBe(false);
    expect(ok({ ...custom("2026-12-10", "2026-12-10"), from: "' or 1=1" })).toBe(false);
  });
  it("is empty, not negative, before it starts", () => {
    const r = resolve(custom("2027-02-01", "2027-02-03"), now);
    expect(r.span.to).toBe(r.span.from);
  });
  it("counts the weekdays that were there", () => {
    expect(weekdayCounts({ from: "2026-12-27", to: "2027-01-31" }, now)).toEqual([
      1, 1, 1, 1, 1, 1, 1,
    ]);
    expect(stepsFor({ from: "2026-12-10", to: "2026-12-10" })).toEqual(["hour"]);
  });
});

const summary = (more: Partial<Summary> = {}): Summary => ({
  gross: 0,
  gross_orders: 0,
  products: 0,
  delivery: 0,
  electronic: 0,
  electronic_orders: 0,
  at_pickup: 0,
  at_pickup_orders: 0,
  reversed: 0,
  reversed_orders: 0,
  orders: 0,
  orders_total: 0,
  kinds: {},
  arrived: 0,
  completed: 0,
  open: 0,
  rejected: 0,
  cancelled: 0,
  no_show: 0,
  prepare_sum: 0,
  prepare_orders: 0,
  prepare_invalid: 0,
  customers: 0,
  returning: 0,
  since: null,
  ...more,
});

describe("comparison", () => {
  it("never shows infinity or a percentage that does not exist", () => {
    expect(change(500, 0, "money", "up")).toMatchObject({
      percent: null,
      tone: "good",
      text: "+5 ر.س، وكانت صفرًا",
    });
    expect(change(0, 500, "money", "up")).toMatchObject({ percent: -100, tone: "bad" });
    expect(change(0, 0, "money", "up")).toMatchObject({ tone: "same", text: "بدون تغيير" });
    expect(change(null, 5, "seconds", "down").text).toBe("لا توجد بيانات كافية في هذه الفترة");
    expect(change(5, null, "seconds", "down").text).toBe("لا توجد بيانات كافية في فترة المقارنة");
  });
  it("knows that less is better for rejection and preparation", () => {
    expect(change(600, 750, "seconds", "down")).toMatchObject({
      percent: -20,
      tone: "good",
      text: "−2 د 30 ث (−20%)",
    });
    expect(change(0.05, 0.02, "rate", "down")).toMatchObject({
      percent: null,
      tone: "bad",
      text: "+3 نقطة مئوية",
    });
  });
  it("has no value where there is nothing to divide by", () => {
    for (const key of ["average", "prepare", "rejection", "completion"] as const)
      expect(metrics[key].value(summary())).toBeNull();
    // 100.00 over 3 orders, to the nearest halala.
    expect(metrics.average.value(summary({ orders: 3, orders_total: 10000 }))).toBe(3333);
    expect(metrics.average.value(summary({ orders: 3, orders_total: 10001 }))).toBe(3334);
    expect(metrics.net.value(summary({ gross: 14500, reversed: 4500 }))).toBe(10000);
    // 2 of the 20 that ended. The 5 still open do not count.
    const s = summary({ rejected: 2, cancelled: 1, no_show: 1, completed: 16, open: 5 });
    expect(metrics.rejection.value(s)).toBe(0.1);
    expect(show("money", 123456789)).toBe("1,234,567.89 ر.س");
    expect(percentName(0.1234)).toBe("12.3%");
  });
});

describe("targets", () => {
  const set = (id: number, value: number | null, valid_from: string): Target => ({
    id,
    metric: "sales",
    period: "month",
    value,
    valid_from,
    actor: "x",
    created_at: "",
  });
  it("keeps the target a past period had", () => {
    const list = [
      set(1, 100, "2026-11-01"),
      set(2, 200, "2026-12-01"),
      set(3, 250, "2026-12-01"),
      set(4, null, "2027-01-01"),
    ];
    expect(
      ["2026-10-05", "2026-11-30", "2026-12-15", "2027-01-02"].map((d) =>
        targetFor(list, "sales", "month", d),
      ),
    ).toEqual([null, 100, 250, null]);
    expect(targetRange("month", "2024-02-10")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(targetRange("week", "2027-01-02")).toEqual({ from: "2026-12-27", to: "2027-01-02" });
  });
  it("does the sums of the example in the brief", () => {
    const range = { from: "2026-12-01", to: "2026-12-31" };
    const p = progress("sales", 30_000_000, 22_500_000, range, riyadh("2026-12-22T12:00"));
    expect(p).toMatchObject({
      share: 0.75,
      remaining: 7_500_000,
      daysLeft: 10,
      perDay: 750_000,
      met: false,
    });
    const over = progress("sales", 30_000_000, 22_500_000, range, now);
    expect(over).toMatchObject({ daysLeft: 0, perDay: null, pace: null });
    expect(progress("rejection", 500, 0.04, range, now)).toMatchObject({
      met: true,
      share: null,
      remaining: null,
    });
    expect(progress("prepare", 600, null, range, now).met).toBe(false);
  });
});

describe("alerts and insights", () => {
  const finance: Finance = {
    refunded: 0,
    refunded_orders: 0,
    pending: 0,
    pending_orders: 0,
    failed: 0,
    failed_orders: 0,
    owed: 0,
    owed_orders: 0,
    card_orders: 0,
    known: 0,
    fee_known: 0,
    fee_final: 0,
    fee: 0,
    expected: 0,
    expected_orders: 0,
    settled: 0,
    settlements: 0,
    sync: null,
    cases: 0,
    case_amount: 0,
  };
  const quiet: AlertData = {
    now: summary(),
    before: summary(),
    finance,
    late: 0,
    waiting: 0,
    soldOut: [],
    missingClosings: [],
    targets: [],
    clock: now,
    test: false,
  };
  it("is silent when nothing is wrong", () => expect(alerts(quiet)).toEqual([]));
  it("puts the critical ones first", () => {
    const found = alerts({
      ...quiet,
      late: 2,
      finance: { ...finance, failed: 2500, failed_orders: 3, card_orders: 4, known: 1 },
    });
    expect(found.map((a) => [a.severity, a.id])).toEqual([
      ["critical", "failed"],
      ["warning", "late"],
      ["info", "unread"],
    ]);
    expect(found[0]!.text).toBe("استردادات متعثرة: 3 طلبات بمبلغ 25 ر.س");
  });
  it("says nothing about a rate from a handful of orders", () => {
    const few = { now: summary({ rejected: 2, completed: 2 }), before: summary({ completed: 4 }) };
    expect(alerts({ ...quiet, ...few })).toEqual([]);
    const many = {
      now: summary({ rejected: 10, completed: 90, prepare_sum: 11800, prepare_orders: 10 }),
      before: summary({ rejected: 2, completed: 98, prepare_sum: 10000, prepare_orders: 10 }),
    };
    expect(alerts({ ...quiet, ...many }).map((a) => a.text)).toEqual([
      "ارتفعت نسبة الرفض من 2% إلى 10%",
      "ارتفع متوسط وقت التحضير بنسبة 18% مقارنة بفترة المقارنة",
    ]);
  });
  it("names the busiest hour only with enough orders", () => {
    const cell = (day: number, hour: number, orders: number): Cell => ({
      day,
      hour,
      orders,
      total: orders * 1000,
      prepare_sum: 0,
      prepare_orders: 0,
      finished: 0,
      rejected: 0,
    });
    // 14 hours after 6:00 is 8 in the evening.
    const cells = [cell(4, 14, 9), cell(5, 14, 3), cell(5, 3, 4)];
    expect(insights(summary(), null, cells)).toEqual([
      "أعلى عدد طلبات خلال الفترة كان يوم الخميس بين 8 م و9 م.",
    ]);
    expect(peaks(cells).hour).toMatchObject({ hour: 14, orders: 12 });
    expect(insights(summary(), null, [cell(4, 14, 9)])).toEqual([]);
  });
});
