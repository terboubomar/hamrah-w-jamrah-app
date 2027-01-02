import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { addOrder, openDatabase, serverClient, type Row } from "@/test/database";

import type { Period } from "./period";
import type { Match, MatchKind } from "./reports";

const fake = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof serverClient>,
  test: false,
  payments: [] as unknown[],
  settlements: [] as unknown[] | null,
  lines: {} as Record<string, unknown[]>,
}));
vi.mock("./orders.server", () => ({
  get db() {
    return fake.db;
  },
}));
vi.mock("./moyasar.server", () => ({
  isConfigured: () => true,
  isTestMode: () => fake.test,
  listPayments: async (_from: string, _to: string, page: number) => ({
    payments: fake.payments.slice((page - 1) * 2, page * 2),
    next: fake.payments.length > page * 2 ? page + 1 : null,
  }),
  listSettlements: async () => fake.settlements && { settlements: fake.settlements, next: null },
  settlementLines: async (id: string) => fake.lines[id] ?? [],
}));

const reports = await import("./reports.server");
const { buildWorkbook } = await import("./report-files.server");

let db: PGlite;
const add = (o: Row) => addOrder(db, o);
beforeAll(async () => {
  db = await openDatabase();
  fake.db = serverClient(db);
}, 60_000);
beforeEach(async () => {
  Object.assign(fake, { test: false, payments: [], settlements: [], lines: {} });
  await db.exec(`truncate public.orders, public.order_events, public.provider_payments, public.provider_settlements,
    public.provider_settlement_lines, public.provider_syncs, public.finance_cases, public.finance_case_events,
    public.daily_closings, public.sales_targets, public.report_exports cascade`);
});

const now = Date.parse("2027-01-02T12:00:00+03:00");
const period = (from: string, to = from, compare: Period["compare"] = "none"): Period => ({
  preset: null,
  from,
  to,
  compare,
});
const sum = async (from: string, to = from) =>
  (await reports.finance(period(from, to), now)).summary.now;
const money = async (from: string, to = from) =>
  (await reports.finance(period(from, to), now)).money.now;
const records = (
  from: string,
  list: Parameters<typeof reports.records>[0]["list"],
  filter = {},
  to = from,
) => reports.records({ period: period(from, to), list, filter, page: 0 }, now);

const D = "2026-12-10"; // A Thursday.
const at = (time: string, date = D) => `${date} ${time}`;
const pickup = { payment_id: "at_pickup" };

describe("sales", () => {
  it("counts paid orders, and money at pickup only once it was collected", async () => {
    await add({ paid: at("12:00"), closed: at("12:30"), subtotal: 3000 });
    await add({
      paid: at("13:00"),
      closed: at("13:30"),
      subtotal: 2000,
      fee: 1400,
      kind: "delivery",
    });
    await add({ ...pickup, paid: at("14:00"), closed: at("14:30"), subtotal: 1000 });
    await add({ ...pickup, paid: at("15:00"), status: "ready", subtotal: 5000 });
    await add({
      ...pickup,
      paid: at("16:00"),
      closed: at("16:10"),
      status: "rejected",
      payment: "refunded",
      subtotal: 7000,
      reason: "لم يحضر العميل",
    });
    await add({
      created: at("17:00"),
      paid: null,
      status: "new",
      payment: "pending",
      payment_id: null,
      subtotal: 9000,
    });
    // 30.00 + 20.00 + 14.00 + 10.00
    expect(await sum(D)).toMatchObject({
      gross: 7400,
      products: 6000,
      delivery: 1400,
      electronic: 6400,
      at_pickup: 1000,
      orders: 3,
      orders_total: 7400,
      reversed: 0,
      arrived: 5,
      completed: 3,
      open: 1,
      no_show: 1,
      rejected: 0,
      cancelled: 0,
      kinds: { delivery: { orders: 1, total: 3400 }, pickup: { orders: 2, total: 4000 } },
    });
    // The unpaid order is owed, and the one nobody came for was never a refund.
    expect(await money(D)).toMatchObject({
      owed: 5000,
      owed_orders: 1,
      refunded: 0,
      refunded_orders: 0,
      pending_orders: 0,
      failed_orders: 0,
    });
  });

  it("takes a rejected sale back once, whatever happens to the refund", async () => {
    await add({ paid: at("12:00"), closed: at("12:30"), subtotal: 10000 });
    await add({
      paid: at("13:00"),
      closed: at("13:05"),
      subtotal: 2500,
      status: "rejected",
      payment: "refunded",
    });
    await add({
      paid: at("13:00"),
      closed: at("13:06"),
      subtotal: 1500,
      status: "rejected",
      payment: "refund_failed",
    });
    await add({
      paid: at("13:00"),
      closed: at("13:07"),
      subtotal: 500,
      status: "rejected",
      payment: "paid",
    });
    const s = await sum(D);
    expect(s).toMatchObject({
      gross: 14500,
      reversed: 4500,
      orders: 1,
      orders_total: 10000,
      rejected: 3,
    });
    expect(s.gross - s.reversed).toBe(10000);
    expect(await money(D)).toMatchObject({ refunded: 2500, failed: 1500, pending: 500 });
  });

  it("puts a sale on the day of payment and its reversal on the day of rejection", async () => {
    const o = await add({
      paid: at("23:00"),
      closed: at("09:00", "2026-12-11"),
      subtotal: 4000,
      status: "rejected",
      payment: "refunded",
    });
    await db.query(
      `insert into public.order_events (order_id, event, actor, created_at) values ($1, 'refunded', 'سارة', '2026-12-12 10:00+03')`,
      [o.id],
    );
    expect(await sum(D)).toMatchObject({ gross: 4000, reversed: 0 });
    expect(await sum("2026-12-11")).toMatchObject({ gross: 0, reversed: 4000 });
    expect((await money("2026-12-11")).refunded).toBe(0);
    expect((await money("2026-12-12")).refunded).toBe(4000);
    expect(await records("2026-12-12", "refunds")).toMatchObject({ total: 1, sum: 4000 });
    expect(await records("2026-12-11", "refunds")).toMatchObject({ total: 0 });
  });

  it("answers an empty period with zeros and no average", async () => {
    expect(await sum(D)).toMatchObject({ gross: 0, orders: 0, customers: 0, since: null });
    expect((await records(D, "gross")).rows).toEqual([]);
  });

  it("keeps test payments out once the live key is in use", async () => {
    await add({ paid: at("12:00"), closed: at("12:30"), subtotal: 3000, test: true });
    await add({ paid: at("12:00"), closed: at("12:30"), subtotal: 1000, test: false });
    expect((await sum(D)).gross).toBe(1000);
    fake.test = true;
    expect((await sum(D)).gross).toBe(4000);
  });
});

describe("business day", () => {
  it("changes at 6:00 in Riyadh, to the second", async () => {
    await add({ paid: at("05:59:59"), closed: at("06:30"), subtotal: 100 });
    await add({ paid: at("06:00:00"), closed: at("06:30"), subtotal: 200 });
    await add({
      paid: at("01:15", "2026-12-11"),
      closed: at("01:30", "2026-12-11"),
      subtotal: 400,
    });
    expect((await sum("2026-12-09")).gross).toBe(100);
    expect((await sum(D)).gross).toBe(600);
  });
  it("crosses months, years and a leap day", async () => {
    await add({
      paid: at("05:59:59", "2027-01-01"),
      closed: at("06:10", "2027-01-01"),
      subtotal: 100,
    });
    await add({
      paid: at("06:00:00", "2027-01-01"),
      closed: at("06:10", "2027-01-01"),
      subtotal: 200,
    });
    await add({
      paid: at("03:00", "2024-03-01"),
      closed: at("03:10", "2024-03-01"),
      subtotal: 300,
    });
    expect((await sum("2026-12-01", "2026-12-31")).gross).toBe(100);
    expect((await sum("2027-01-01")).gross).toBe(200);
    expect((await sum("2024-02-29")).gross).toBe(300);
  });
  it("counts money at pickup on the day it was collected: in at 5:57, paid at 6:08", async () => {
    await add({
      ...pickup,
      paid: at("05:57"),
      accepted: at("05:58"),
      ready: at("06:05"),
      closed: at("06:08"),
      subtotal: 2000,
    });
    expect(await sum("2026-12-09")).toMatchObject({ gross: 0, arrived: 1, completed: 1 });
    expect(await sum(D)).toMatchObject({ gross: 2000, at_pickup: 2000, arrived: 0 });
  });
});

describe("charts", () => {
  it("has a point for every step, with the days nobody ordered", async () => {
    await add({ paid: at("06:00"), closed: at("06:30"), subtotal: 100 });
    await add({
      paid: at("05:30", "2026-12-13"),
      closed: at("05:40", "2026-12-13"),
      subtotal: 300,
    });
    const p = period(D, "2026-12-13");
    const day = (await reports.sales(p, "day", undefined, now)).series.now;
    expect(day.map((d) => [d.at, d.gross])).toEqual([
      ["2026-12-10T00", 100],
      ["2026-12-11T00", 0],
      ["2026-12-12T00", 300],
      ["2026-12-13T00", 0],
    ]);
    // Weeks start on Sunday: 6 and 13 December.
    const week = (await reports.sales(p, "week", undefined, now)).series.now;
    expect(week.map((d) => [d.at, d.gross])).toEqual([
      ["2026-12-06T00", 400],
      ["2026-12-13T00", 0],
    ]);
    const month = (await reports.sales(p, "month", undefined, now)).series.now;
    expect(month.map((d) => [d.at, d.gross])).toEqual([["2026-12-01T00", 400]]);
    const hour = (await reports.sales(period(D), "hour", undefined, now)).series.now;
    expect(hour).toHaveLength(24);
    expect(hour[0]).toMatchObject({ at: "2026-12-10T00", gross: 100 });
  });
  it("puts an order in the cell of its weekday and hour", async () => {
    // Friday 1:15 at night still belongs to Thursday, 19 hours after 6:00.
    await add({
      paid: at("01:15", "2026-12-11"),
      accepted: at("01:16", "2026-12-11"),
      ready: at("01:26", "2026-12-11"),
      closed: at("01:30", "2026-12-11"),
      subtotal: 400,
    });
    const { cells } = await reports.hours(period(D), now);
    expect(cells).toEqual([
      {
        day: 4,
        hour: 19,
        orders: 1,
        total: 400,
        prepare_sum: 600,
        prepare_orders: 1,
        finished: 1,
        rejected: 0,
      },
    ]);
    expect((await records(D, "sales", { weekday: 4, hour: 19 })).total).toBe(1);
    expect((await records(D, "sales", { weekday: 4, hour: 18 })).total).toBe(0);
  });
});

describe("operations", () => {
  it("measures only orders with both times in a possible order", async () => {
    const day = (accepted: string, ready: string, closed: string, more: Row = {}) =>
      add({
        paid: at("12:00"),
        accepted: at(accepted),
        ready: at(ready),
        closed: at(closed),
        ...more,
      });
    await day("12:01", "12:11", "12:20"); // 60 s, 600 s, 540 s
    await day("12:02", "12:22", "12:30"); // 120 s, 1200 s, 480 s
    await day("12:03", "12:02", "12:30"); // 180 s, ready before it was accepted
    await add({ paid: at("12:00"), closed: at("12:30") }); // No times at all.
    const { report, summary } = await reports.operations(period(D), now);
    expect(report.now.stages.accept).toMatchObject({
      orders: 3,
      invalid: 0,
      average: 120,
      median: 120,
    });
    expect(report.now.stages.prepare).toMatchObject({
      orders: 2,
      invalid: 1,
      average: 900,
      median: 900,
      p90: 1140,
      over: 1,
    });
    expect(summary.now).toMatchObject({ prepare_sum: 1800, prepare_orders: 2, prepare_invalid: 1 });
    expect((await records(D, "prepared")).total).toBe(2);
  });
  it("names an employee only from the event list", async () => {
    const o = await add({
      paid: at("12:00"),
      accepted: at("12:01"),
      ready: at("12:11"),
      closed: at("12:20"),
    });
    await add({
      paid: at("12:00"),
      accepted: at("12:05"),
      ready: at("12:11"),
      closed: at("12:20"),
    });
    await db.query(
      `insert into public.order_events (order_id, event, actor) values ($1, 'accepted', 'سارة')`,
      [o.id],
    );
    expect((await reports.operations(period(D), now)).report.now.people).toEqual([
      { actor: "سارة", accept_orders: 1, accept_avg: 60, prepare_orders: 0, prepare_avg: null },
    ]);
  });
  it("keeps the customer's own cancelling apart from the branch's rejecting", async () => {
    const no = {
      status: "rejected",
      payment: "refunded",
      paid: at("12:00"),
      closed: at("12:05"),
    } as const;
    await add({ ...no, reason: "صنف غير متوفر", subtotal: 1000 });
    await add({ ...no, reason: "صنف غير متوفر", subtotal: 2000, payment: "refund_failed" });
    await add({ ...no, reason: "ألغاه العميل", subtotal: 3000 });
    await add({ ...no, ...pickup, reason: "لم يحضر العميل", subtotal: 4000 });
    await add({ paid: at("12:00"), closed: at("12:30") });
    const r = await reports.operations(period(D), now);
    expect(r.summary.now).toMatchObject({ rejected: 2, cancelled: 1, no_show: 1, completed: 1 });
    expect(r.rejections).toEqual([
      {
        reason: "صنف غير متوفر",
        outcome: "rejected",
        orders: 2,
        total: 3000,
        paid: 3000,
        refunded: 1000,
        owed: 2000,
      },
      {
        reason: "ألغاه العميل",
        outcome: "cancelled",
        orders: 1,
        total: 3000,
        paid: 3000,
        refunded: 3000,
        owed: 0,
      },
      {
        reason: "لم يحضر العميل",
        outcome: "no_show",
        orders: 1,
        total: 4000,
        paid: 0,
        refunded: 0,
        owed: 0,
      },
    ]);
    expect((await records(D, "lost", { reason: "صنف غير متوفر" })).sum).toBe(3000);
  });
});

describe("products", () => {
  const line = (
    item_id: string | undefined,
    name: string,
    quantity: number,
    total: number,
    choices: string[] = [],
  ) => ({
    ...(item_id && { item_id }),
    name,
    quantity,
    total,
    choices,
  });
  it("follows the menu's id: a new name is the same product, an equal name is not", async () => {
    await add({
      paid: at("12:00"),
      closed: at("12:30"),
      items: [line("a", "صحن قديم", 2, 4000, ["ثوم"]), line("b", "بطاطس", 1, 700)],
      fee: 1400,
      kind: "delivery",
    });
    await add({
      paid: at("13:00"),
      closed: at("13:30"),
      items: [line("a", "صحن جديد", 1, 2200, ["ثوم", "حار"]), line("c", "بطاطس", 3, 2700)],
    });
    await add({
      paid: at("13:00"),
      closed: at("13:30"),
      items: [line(undefined, "بلا رقم", 1, 500)],
    });
    await add({
      paid: at("13:00"),
      closed: at("13:30"),
      items: [line("a", "صحن جديد", 9, 9999)],
      status: "rejected",
      payment: "refunded",
    });
    const r = (await reports.products(period(D), now)).now;
    expect(r.products.map((p) => [p.item, p.name, p.quantity, p.orders, p.total])).toEqual([
      ["a", "صحن جديد", 3, 2, 6200],
      ["c", "بطاطس", 3, 1, 2700],
      ["b", "بطاطس", 1, 1, 700],
      ["name:بلا رقم", "بلا رقم", 1, 1, 500],
    ]);
    // The lines add up to the orders without delivery.
    expect(r.subtotal).toBe(10100);
    expect(r.products.reduce((n, p) => n + p.total, 0)).toBe(r.subtotal);
    expect(r.choices).toEqual([
      { name: "ثوم", quantity: 3, orders: 2 },
      { name: "حار", quantity: 1, orders: 1 },
    ]);
    expect(r.pairs).toEqual([
      { a: "a", b: "b", orders: 1 },
      { a: "a", b: "c", orders: 1 },
    ]);
    expect((await records(D, "sales", { item: "a" })).total).toBe(2);
    const one = (await reports.sales(period(D), "day", "a", now)).series.now;
    expect(one[0]).toMatchObject({ orders: 2, orders_total: 6200 });
  });
});

describe("customers", () => {
  it("looks at the whole history to call someone new", async () => {
    const [old, fresh, twice] = ["0500000001", "0500000002", "0500000003"];
    await add({
      phone: old,
      paid: at("12:00", "2026-06-01"),
      closed: at("12:30", "2026-06-01"),
      subtotal: 1000,
    });
    await add({ phone: old, paid: at("12:00"), closed: at("12:30"), subtotal: 2000 });
    await add({ phone: fresh, paid: at("12:00"), closed: at("12:30"), subtotal: 6000 });
    // A rejected order before is not a purchase.
    await add({
      phone: fresh,
      paid: at("12:00", "2026-11-01"),
      closed: at("12:01", "2026-11-01"),
      status: "rejected",
      payment: "refunded",
    });
    await add({ phone: twice, paid: at("12:00"), closed: at("12:30"), subtotal: 3000 });
    await add({
      phone: twice,
      paid: at("12:00", "2026-12-14"),
      closed: at("12:30", "2026-12-14"),
      subtotal: 3000,
    });
    const p = period(D, "2026-12-14");
    const { now: c } = await reports.customers(p, now);
    expect(c).toMatchObject({
      customers: 3,
      new: 2,
      returning: 1,
      repeat: 2,
      orders: 4,
      total: 14000,
      second: 1,
      known: 3,
    });
    // 192 days for the first and 4 for the third.
    expect(Number(c.gap_days)).toBe(98);
    expect(c.frequency).toEqual([2, 1, 0, 0]);
    expect(c.spending).toEqual([1, 2, 0, 0, 0]);
    expect(c.top[0]).toMatchObject({ phone: fresh, total: 6000 });
    expect(c.top.find((t) => t.phone === old)).toMatchObject({
      total: 2000,
      lifetime: 3000,
      lifetime_orders: 2,
    });
    expect((await sum(D, "2026-12-14")).returning).toBe(1);
    // On 2 January everybody bought less than 30 days ago.
    expect(c.quiet).toEqual([0, 0, 0]);
    const later = await reports.customers(p, Date.parse("2027-02-15T12:00:00+03:00"));
    expect(later.now.quiet).toEqual([3, 3, 0]);
  });
});

describe("records", () => {
  it("explains every figure with the same count and sum, page by page", async () => {
    await db.exec(`insert into public.orders (request_id, customer_name, customer_phone, fulfilment, items, subtotal, total,
        status, payment_status, payment_id, paid_at, accepted_at, ready_at, closed_at, reject_reason)
      select gen_random_uuid(), 'عميل', '05' || lpad((n % 300)::text, 8, '0'), 'pickup', '[{"item_id":"a","name":"x","quantity":1,"total":100}]',
        1000 + n, 1000 + n, case when n % 10 = 0 then 'rejected' else 'collected' end, case when n % 10 = 0 then 'refunded' else 'paid' end,
        case when n % 3 = 0 then 'at_pickup' else 'm' || n end, t, t + interval '1 minute', t + interval '9 minutes', t + interval '20 minutes', null
      from generate_series(1, 2500) n, lateral (select timestamptz '2026-12-10 06:00+03' + n * interval '30 seconds') x(t)`);
    const s = await sum(D);
    for (const [list, count, total] of [
      ["gross", s.gross_orders, s.gross],
      ["sales", s.orders, s.orders_total],
      ["reversed", s.reversed_orders, s.reversed],
      ["arrived", s.arrived, undefined],
      ["completed", s.completed, undefined],
      ["rejected", s.rejected, undefined],
      ["prepared", s.prepare_orders, undefined],
    ] as const) {
      const r = await records(D, list);
      expect([list, r.total]).toEqual([list, count]);
      if (total !== undefined) expect(r.sum).toBe(total);
    }
    // 2,250 kept, and 83 of the 250 rejected ones were never paid.
    expect(s).toMatchObject({
      orders: 2250,
      arrived: 2500,
      rejected: 250,
      gross_orders: 2417,
      reversed_orders: 167,
    });
    const all = await reports.everyRecord(period(D), "gross", {}, now);
    expect(new Set(all.rows.map((r) => r.id)).size).toBe(2417);
    expect(all.rows.reduce((n, r) => n + r.total, 0)).toBe(s.gross);
    const pages = await Promise.all(
      [0, 1, 2].map((page) =>
        reports.records({ period: period(D), list: "gross", filter: {}, page }, now),
      ),
    );
    expect(new Set(pages.flatMap((p) => p.rows.map((r) => r.id))).size).toBe(150);
    const first = pages[0]!.rows[0]!;
    expect((await records(D, "gross", { search: String(first.order_no) })).rows[0]!.id).toBe(
      first.id,
    );
    expect(
      (await records(D, "gross", { min: 3400, max: 3500 })).rows.every((r) => r.total >= 3400),
    ).toBe(true);
  }, 30_000);
  it("lists refunds that never arrived, however old", async () => {
    await add({
      paid: at("12:00", "2026-10-01"),
      closed: at("12:05", "2026-10-01"),
      status: "rejected",
      payment: "refund_failed",
      subtotal: 900,
    });
    expect(await money(D)).toMatchObject({ failed: 900, failed_orders: 1 });
    expect(await records(D, "refunds", { refund: "failed" })).toMatchObject({ total: 1, sum: 900 });
  });
});

describe("reconciliation", () => {
  const moyasar = (id: string, amount: number, more = {}) => ({
    id,
    amount,
    status: "paid",
    currency: "SAR",
    fee: 100,
    refunded: 0,
    refunded_at: null,
    invoice_id: null,
    order_ref: null,
    method: "mada",
    created_at: "2026-12-10T09:00:00Z",
    ...more,
  });
  async function read() {
    const { id } = await reports.startSync(period(D), "مدير", now);
    let step;
    do step = await reports.continueSync(id);
    while (!step.done);
    return step.found;
  }
  const kinds = async () => {
    const { rows } = await reports.matches({ period: period(D), kind: null, page: 0 }, now);
    return Object.fromEntries(rows.map((r: Match) => [r.reference, r.kind])) as Record<
      string,
      MatchKind
    >;
  };
  const paid = (payment_id: string, subtotal: number, more: Row = {}) =>
    add({ payment_id, subtotal, paid: at("12:00"), closed: at("12:30"), ...more });

  it("says the data is missing until Moyasar was read", async () => {
    await paid("p1", 1000);
    expect(await kinds()).toEqual({ p1: "INSUFFICIENT_DATA" });
    expect(await money(D)).toMatchObject({ card_orders: 1, known: 0, fee_known: 0, sync: null });
  });

  it("gives each difference its own name", async () => {
    const no = { status: "rejected" as const, closed: at("12:05") };
    await paid("ok", 1000);
    await paid("amount", 1000);
    await paid("gone", 1000);
    await paid("failed", 1000);
    await paid("twice", 1000);
    await paid("twice", 1000);
    await paid("back", 1000, { ...no, payment: "refunded" });
    await paid("notback", 1000, { ...no, payment: "refunded" });
    await paid("half", 1000, { ...no, payment: "refunded" });
    await paid("waiting", 1000, { ...no, payment: "paid" });
    await paid("broken", 1000, { ...no, payment: "refund_failed" });
    await paid("outside", 1000);
    const late = await add({
      paid: null,
      created: at("12:00"),
      status: "new",
      payment: "pending",
      payment_id: null,
    });
    fake.payments = [
      moyasar("ok", 1000),
      moyasar("amount", 1001),
      moyasar("failed", 1000, { status: "failed" }),
      moyasar("twice", 1000),
      moyasar("back", 1000, { status: "refunded", refunded: 1000 }),
      moyasar("notback", 1000),
      moyasar("half", 1000, { refunded: 400 }),
      moyasar("waiting", 1000),
      moyasar("broken", 1000),
      moyasar("outside", 1000, { refunded: 1000, status: "refunded" }),
      moyasar("stranger", 777),
      moyasar("late", 1000, { order_ref: late.id }),
      moyasar("declined", 1000, { status: "failed" }),
    ];
    // All thirteen but «ok» and «back». The doubled reference is one difference.
    expect(await read()).toBe(11);
    expect(await kinds()).toEqual({
      ok: "MATCHED",
      amount: "AMOUNT_MISMATCH",
      gone: "PAYMENT_NOT_FOUND",
      failed: "PAYMENT_NOT_FOUND",
      twice: "DUPLICATE_REFERENCE",
      back: "MATCHED",
      notback: "REFUND_MISMATCH",
      half: "REFUND_MISMATCH",
      waiting: "PENDING_REFUND",
      broken: "PENDING_REFUND",
      outside: "REFUND_MISMATCH",
      stranger: "ORDER_NOT_FOUND",
      late: "UNEXPECTED_PAYMENT",
    });
    const { rows } = await reports.matches(
      { period: period(D), kind: "AMOUNT_MISMATCH", page: 0 },
      now,
    );
    expect(rows).toMatchObject([{ expected: 1000, actual: 1001 }]);
    // Nothing went back yet, so the whole amount is the difference.
    const waiting = await reports.matches(
      { period: period(D), kind: "PENDING_REFUND", page: 0 },
      now,
    );
    expect(waiting.rows.map((r) => [r.expected, r.actual])).toEqual([
      [1000, 0],
      [1000, 0],
    ]);
    // A second reading, or the same answer twice, adds nothing.
    expect(await read()).toBe(0);
    expect((await reports.cases({ status: null, page: 0 })).total).toBe(11);
    expect((await records(D, "gross", { check: "open" })).total).toBeGreaterThan(0);
    expect(
      (await records(D, "gross", { check: "ok" })).rows.map((r) => r.payment_id).sort(),
    ).toEqual(["back", "ok"]);
  });

  it("does not judge a refund with data read before the rejection", async () => {
    await paid("p1", 1000);
    fake.payments = [moyasar("p1", 1000)];
    await read();
    await db.exec(
      `update public.orders set status = 'rejected', payment_status = 'refunded', closed_at = now() + interval '1 minute'`,
    );
    expect(await kinds()).toEqual({ p1: "INSUFFICIENT_DATA" });
  });

  it("knows the fee, the settlement and a settlement that does not add up", async () => {
    await paid("s1", 25000);
    await paid("s2", 10000);
    await paid("s3", 5000);
    fake.payments = [
      moyasar("s1", 25000, { fee: 700 }),
      moyasar("s2", 10000, { fee: 300 }),
      moyasar("s3", 5000, { fee: null }),
    ];
    const settlement = { currency: "SAR", created_at: "2026-12-10T20:00:00Z" };
    fake.settlements = [
      { ...settlement, id: "set1", amount: 24209, fee: 500, settlement_count: 1 },
      { ...settlement, id: "set2", amount: 9999, fee: 0, settlement_count: 1 },
    ];
    fake.lines = {
      set1: [
        {
          line: 1,
          payment_id: "s1",
          type: "payment",
          payment_amount: 25000,
          amount: 24209,
          fee: 791,
        },
      ],
      set2: [{ line: 1, payment_id: null, type: "fee", payment_amount: null, amount: -50, fee: 0 }],
    };
    expect(await read()).toBe(1);
    expect((await kinds())["set2"]).toBe("SETTLEMENT_MISMATCH");
    // The final 7.91 for the first, the estimated 3.00 for the second, nothing known for the third.
    expect(await money(D)).toMatchObject({
      card_orders: 3,
      known: 3,
      fee_known: 2,
      fee_final: 1,
      fee: 1091,
      expected: 9700,
      expected_orders: 1,
      settled: 24209 - 500 + 9999,
      settlements: 2,
      cases: 1,
      case_amount: 10049,
    });
    const [row] = (await records(D, "gross", { search: "s1" })).rows;
    expect(row).toMatchObject({ settlement_id: "set1", fee: 791, fee_final: true });
  });

  it("works without access to settlements, and says so", async () => {
    await paid("p1", 1000);
    fake.payments = [moyasar("p1", 1000)];
    fake.settlements = null;
    await read();
    expect((await money(D)).sync).toMatchObject({ settlements_ok: false });
    expect(await kinds()).toEqual({ p1: "MATCHED" });
  });

  it("keeps the history of a difference and never its amounts", async () => {
    await paid("amount", 1000);
    fake.payments = [moyasar("amount", 900)];
    await read();
    const [c] = (await reports.cases({ status: "new", page: 0 })).rows;
    const review = { id: c!.id, seen: "new", status: "resolved", note: "راجعته مع ميسر" } as const;
    await reports.reviewCase(review, "مدير");
    await expect(reports.reviewCase(review, "آخر")).rejects.toThrow("changed");
    const [after] = (await reports.cases({ status: null, page: 0 })).rows;
    expect(after).toMatchObject({
      status: "resolved",
      expected: 1000,
      actual: 900,
      events: [{ actor: "مدير", note: "راجعته مع ميسر" }],
    });
    expect((await money(D)).cases).toBe(0);
    for (const sql of [
      "update public.finance_cases set actual = 1000",
      "delete from public.finance_case_events",
      "update public.daily_closings set declared = 1",
    ])
      await expect(
        db.transaction(async (tx) => {
          await tx.exec("set local role service_role");
          await tx.exec(sql);
        }),
      ).rejects.toThrow(/permission denied/);
  });
});

describe("daily closing", () => {
  const close = { date: D, seen: null, declared: 1000, note: "" };
  it("closes a finished day with the server's own figures", async () => {
    await add({ ...pickup, paid: at("14:00"), closed: at("14:30"), subtotal: 1000 });
    await add({ paid: at("14:00"), closed: at("14:30"), subtotal: 2000 });
    await expect(reports.closeDay({ ...close, date: "2027-01-02" }, "مدير", now)).rejects.toThrow(
      "day_running",
    );
    await expect(reports.closeDay({ ...close, declared: 900 }, "مدير", now)).rejects.toThrow(
      "note_needed",
    );
    expect((await reports.closing(D, now)).missing).toEqual([D]);
    await reports.closeDay(close, "مدير", now);
    await expect(reports.closeDay(close, "آخر", now)).rejects.toThrow("changed");
    const first = await reports.closing(D, now);
    expect(first.missing).toEqual([]);
    expect(first.history).toMatchObject([
      {
        kind: "closed",
        declared: 1000,
        actor: "مدير",
        snapshot: { electronic: 2000, at_pickup: 1000 },
      },
    ]);

    // A later rejection changes the day's figures, not the stored ones.
    await db.exec(
      `update public.orders set status = 'rejected', payment_status = 'refunded', closed_at = '2026-12-10 23:00+03' where payment_id <> 'at_pickup'`,
    );
    const after = await reports.closing(D, now);
    expect(after.current.net).toBe(1000);
    expect(after.history[0]!.snapshot!.net).toBe(3000);

    const seen = after.history[0]!.id;
    await reports.reopenDay({ date: D, seen, note: "استرداد متأخر" }, "مدير");
    const open = await reports.closing(D, now);
    await reports.closeDay({ ...close, seen: open.history[0]!.id }, "مدير", now);
    expect((await reports.closing(D, now)).history.map((h) => h.kind)).toEqual([
      "closed",
      "reopened",
      "closed",
    ]);
  });
  it("asks for a word when a refund of the day is still open", async () => {
    await add({
      paid: at("14:00"),
      closed: at("14:30"),
      status: "rejected",
      payment: "refund_failed",
    });
    await expect(reports.closeDay({ ...close, declared: 0 }, "مدير", now)).rejects.toThrow(
      "note_needed",
    );
  });
});

describe("targets", () => {
  it("counts from the start of the running period and leaves older ones alone", async () => {
    await reports.setTarget(
      { metric: "sales", period: "month", value: 30_000_000 },
      "مدير",
      Date.parse("2026-12-20T12:00:00+03:00"),
    );
    await reports.setTarget({ metric: "sales", period: "month", value: 10_000 }, "مدير", now);
    await add({
      paid: at("12:00", "2027-01-01"),
      closed: at("12:30", "2027-01-01"),
      subtotal: 7500,
    });
    const { rows, history } = await reports.targets(now);
    expect(history.map((t) => t.valid_from)).toEqual(["2026-12-01", "2027-01-01"]);
    const month = rows.find((r) => r.metric === "sales" && r.period === "month")!;
    // 75.00 of 100.00 on the 2nd: 25.00 over 30 days is 0.84 a day, rounded up.
    expect(month.progress).toMatchObject({
      share: 0.75,
      remaining: 2500,
      daysLeft: 30,
      perDay: 84,
      met: false,
    });
    expect(rows.filter((r) => r.target !== null)).toHaveLength(1);
    await reports.setTarget({ metric: "sales", period: "month", value: null }, "مدير", now);
    expect((await reports.targets(now)).rows.every((r) => r.target === null)).toBe(true);
  });
});

describe("rights", () => {
  it("lets nobody but the server read or run the reports", async () => {
    const calls = [
      "select * from public.order_facts",
      "select * from public.provider_payments",
      "select * from public.daily_closings",
      "select * from public.finance_cases",
      "select * from public.report_exports",
      "select * from public.sales_targets",
      "select public.report_summary(now(), now(), true)",
      "select public.report_orders('gross', now(), now(), true, '{}', 1, 0)",
      "select public.closing_add('2026-12-10', 'closed', null, '{}', 0, 'x', 'x')",
      "select public.target_add('sales', 'day', 1, '2026-12-10', 'x')",
      "select * from public.reconcile(now(), now(), true)",
      "select public.case_review(1, 'new', 'resolved', 'x', 'x')",
    ];
    for (const role of ["anon", "authenticated"])
      for (const sql of calls)
        await expect(
          db.transaction(async (tx) => {
            await tx.exec(`set local role ${role}`);
            await tx.query(sql);
          }),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
    // None was forgotten.
    const { rows } =
      await db.query(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.proname <> 'is_staff' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(rows).toEqual([]);
  });
  it("says not ready before the change is applied", async () => {
    const real = fake.db;
    fake.db = {
      ...real,
      rpc: async () => ({ data: null, error: { code: "PGRST202", message: "x" } }),
    };
    expect(await reports.reportsReady()).toBe(false);
    await expect(sum(D)).rejects.toThrow("not_ready");
    fake.db = real;
    expect(await reports.reportsReady()).toBe(true);
  });
});

describe("files", () => {
  it("has the same totals as the pages", async () => {
    await add({
      paid: at("12:00"),
      closed: at("12:30"),
      subtotal: 3050,
      phone: "0501234567",
      name: "=HYPERLINK(1)",
    });
    await add({ ...pickup, paid: at("14:00"), closed: at("14:30"), subtotal: 1000 });
    await add({
      paid: at("13:00"),
      closed: at("13:05"),
      subtotal: 2500,
      status: "rejected",
      payment: "refunded",
    });
    const { book, rows } = await buildWorkbook(
      { report: "full", period: period(D, "2026-12-12"), filter: {} },
      now,
    );
    expect(book.sheets.map((s) => s.name)).toEqual([
      "01 — الملخص التنفيذي",
      "02 — المبيعات",
      "03 — الطلبات",
      "04 — المدفوعات",
      "05 — الاستردادات",
      "06 — المطابقة",
      "07 — الفروقات",
      "08 — التفاصيل",
      "09 — تعريف المؤشرات",
    ]);
    expect(rows).toBeGreaterThan(10);
    const s = await sum(D, "2026-12-12");
    const [, sales, , payments, refunds, , , details] = book.sheets;
    const column = (i: number) => sales!.rows.reduce((n, r) => n + (r[i] as number), 0);
    expect([column(2), column(3), column(4), column(5)]).toEqual([6550, 2500, 4050, 2]);
    expect(sales!.total).toEqual(["المجموع", null, s.gross, s.reversed, 4050, s.orders, 2025]);
    expect(payments!.total![4]).toBe(s.gross);
    expect(refunds!.total![2]).toBe(2500);
    expect(details!.total![4]).toBe(4050);
    const facts = Object.fromEntries(book.facts);
    expect(facts["يوم العمل"]).toContain("الرياض");
    expect(Object.keys(facts)).toEqual(
      expect.arrayContaining(["المطعم", "الفترة", "أُنشئ", "التصفية", "العملة"]),
    );
  });
  it("carries its filter and builds every report", async () => {
    await add({ paid: at("12:00"), closed: at("12:30"), kind: "car" });
    const { REPORT_KEYS } = await import("./report-list");
    for (const report of REPORT_KEYS)
      expect(
        (await buildWorkbook({ report, period: period(D), filter: {} }, now)).book.sheets.length,
      ).toBeGreaterThan(1);
    const { book } = await buildWorkbook(
      { report: "orders", period: period(D), filter: { kind: "delivery" }, list: "sales" },
      now,
    );
    expect(Object.fromEntries(book.facts)["التصفية"]).toBe("نوع الطلب: توصيل");
    expect(book.sheets[0]!.rows).toHaveLength(0);
  });
});
