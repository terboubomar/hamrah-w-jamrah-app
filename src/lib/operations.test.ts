import { describe, expect, it } from "vitest";

import {
  branchColumns,
  branchInput,
  branchNow,
  DEFAULTS,
  formatSpan,
  keepPlaces,
  linkState,
  noFilter,
  noticesOf,
  operationsInput,
  paymentLabel,
  queueOf,
  readOperations,
  statusLabel,
  timelineOf,
  timing,
  type QueueFilter,
  type QueueOrder,
} from "./operations";

const NOW = Date.parse("2027-01-02T17:00:00Z"); // 20:00 in Riyadh
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const order = (order_no: number, more: Partial<QueueOrder> = {}): QueueOrder => ({
  id: String(order_no),
  order_no,
  customer_name: `عميل ${order_no}`,
  customer_phone: "0500000001",
  fulfilment: "pickup",
  note: null,
  items: [],
  total: 1100,
  status: "new",
  payment_status: "paid",
  payment_id: "pay",
  paid_at: ago(10),
  accepted_at: null,
  ready_at: null,
  ...more,
});
const health = (o: QueueOrder) => timing(o, NOW, DEFAULTS).health;

describe("timers", () => {
  it("writes seconds, minutes and hours", () => {
    expect([35, 522, 3599, 4500].map(formatSpan)).toEqual(["35 ث", "08:42", "59:59", "1 س 15 د"]);
  });
  it("measures each stage from its own start", () => {
    const accepted = order(1, { status: "accepted", paid_at: ago(900), accepted_at: ago(300) });
    expect(timing(accepted, NOW, DEFAULTS)).toMatchObject({
      stage: "prepare",
      seconds: 300,
      total: 900,
      health: "normal",
    });
    const ready = { status: "ready" as const, paid_at: ago(4000), ready_at: ago(500) };
    expect(timing(order(1, ready), NOW, DEFAULTS)).toMatchObject({
      stage: "collect",
      health: "near",
    });
    expect(timing(order(1, { ...ready, fulfilment: "delivery" }), NOW, DEFAULTS)).toMatchObject({
      stage: "handover",
      health: "late",
    });
  });
  it("turns near, late and critical exactly at the limits", () => {
    expect([29, 30, 45, 60].map((s) => health(order(1, { paid_at: ago(s) })))).toEqual([
      "normal",
      "near",
      "late",
      "critical",
    ]);
  });
  it("survives missing, broken and future times", () => {
    for (const accepted_at of [null, "nonsense"])
      expect(timing(order(1, { status: "accepted", accepted_at }), NOW, DEFAULTS)).toMatchObject({
        seconds: null,
        health: "normal",
      });
    expect(timing(order(1, { paid_at: ago(-60) }), NOW, DEFAULTS).seconds).toBe(0);
  });
  it("stops with the order, also across the 6:00 start of the day", () => {
    const closed = {
      paid_at: "2027-01-02T02:50:00Z",
      closed_at: "2027-01-02T03:10:00Z",
    };
    for (const status of ["collected", "rejected"] as const)
      expect(timing({ ...order(1), ...closed, status }, NOW, DEFAULTS)).toMatchObject({
        stage: null,
        total: 1200,
        health: "normal",
      });
  });
});

describe("the queue", () => {
  const orders = [
    order(4, { status: "ready", payment_id: "at_pickup", paid_at: ago(3000), ready_at: ago(60) }),
    order(3, { status: "accepted", paid_at: ago(1500), accepted_at: ago(1400) }),
    order(2, { paid_at: ago(20), fulfilment: "delivery", customer_phone: "0555555555" }),
    order(1, { paid_at: ago(20), note: "استلام من السيارة: كامري" }),
    order(9, { status: "rejected", payment_status: "refund_failed" }),
  ];
  const list = (filter: Partial<QueueFilter>) =>
    queueOf(orders, { ...noFilter, ...filter }, NOW, DEFAULTS).map((o) => o.order_no);
  it("filters", () => {
    expect(list({})).toEqual([1, 2, 3, 4]);
    expect(list({ only: "late" })).toEqual([3]);
    expect(list({ only: "review" })).toEqual([9]);
    expect(list({ type: "car" })).toEqual([1]);
    expect(list({ type: "pickup" })).toEqual([3, 4]);
    expect(list({ pay: "owed" })).toEqual([4]);
    expect(list({ age: "20" })).toEqual([3, 4]);
    expect(list({ search: "+966 555" })).toEqual([2]);
    expect(list({ search: "عميل 3" })).toEqual([3]);
  });
  it("sorts, and equal times keep one order", () => {
    expect(list({ sort: "newest" })).toEqual([1, 2, 3, 4]);
    expect(list({ sort: "oldest" })).toEqual([4, 3, 1, 2]);
    expect(list({ sort: "waiting" })).toEqual([3, 4, 1, 2]);
    expect(list({ sort: "urgent" })[0]).toBe(3);
  });
  it("does not move rows under a finger", () => {
    expect(keepPlaces(["n", "b", "a"], ["a", "gone", "b"])).toEqual(["a", "b", "n"]);
  });
  it("names what needs an answer, and groups many alike", () => {
    expect(noticesOf(orders, NOW, DEFAULTS, true).map((n) => [n.id, n.urgent])).toEqual([
      ["9", true],
      ["1", false],
      ["2", false],
      ["3", true],
    ]);
    expect(noticesOf(orders, NOW, DEFAULTS, false)).toHaveLength(3);
    const rush = [1, 2, 3, 4, 5].map((n) => order(n, { paid_at: ago(90) }));
    expect(noticesOf(rush, NOW, DEFAULTS, true)).toMatchObject([{ only: "new", urgent: true }]);
  });
  it("never calls unpaid money collected", () => {
    const pickup = { payment_id: "at_pickup" };
    expect(paymentLabel(order(1, pickup))).toBe("الدفع عند الاستلام");
    expect(paymentLabel(order(1, { ...pickup, status: "collected" }))).toBe("مدفوع");
    const called = order(1, { ...pickup, status: "rejected", payment_status: "refunded" });
    expect([statusLabel(called), paymentLabel(called)]).toEqual(["ملغي", "لم يُدفع"]);
    expect(paymentLabel(orders[4]!)).toBe("تعذّر الاسترداد");
  });
});

describe("the branch", () => {
  const row = { is_open: true, branch_load: "normal" as const, paused_until: null };
  const pause = (minutes: number | null) =>
    branchColumns({ mode: "paused", minutes, reason: "صيانة", seen: null }, "سارة", NOW);
  const later = (m: number) => NOW + m * 60_000;

  it("works as before while the new columns are missing", () => {
    expect(branchNow({ is_open: true }, NOW)).toMatchObject({ accepting: true, load: "normal" });
    expect(branchNow({ is_open: false }, NOW)).toMatchObject({ accepting: false, reopensAt: null });
  });
  it("opens by itself when a timed pause ends", () => {
    const paused = { ...row, ...pause(30) };
    expect(branchNow(paused, later(29))).toMatchObject({
      accepting: false,
      reopensAt: new Date(later(30)).toISOString(),
    });
    expect(branchNow(paused, later(30)).accepting).toBe(true);
  });
  it("lets a later decision win over the timer", () => {
    const closed = { ...row, ...pause(30), ...pause(null) };
    expect(branchNow(closed, later(600))).toMatchObject({ accepting: false, reopensAt: null });
    const opened = {
      ...row,
      ...pause(30),
      ...branchColumns({ mode: "busy", seen: null }, "سارة", later(5)),
    };
    expect(branchNow(opened, later(6))).toMatchObject({ accepting: true, load: "busy" });
  });
  it("keeps to the working hours, past midnight too", () => {
    const hours = { ...DEFAULTS, hours: { opens: "18:00", closes: "03:00" } };
    const at = (iso: string, more = {}) =>
      branchNow({ ...row, operations: hours, ...more }, Date.parse(iso));
    expect(at("2027-01-02T23:59:00Z").accepting).toBe(true); // 02:59
    expect(at("2027-01-03T00:00:00Z")).toMatchObject({
      accepting: false,
      cause: "hours",
      reopensAt: "2027-01-03T15:00:00.000Z",
    });
    // A pause that ends at 03:10 does not open a closed branch.
    const ended = { paused_until: "2027-01-03T00:10:00Z" };
    expect(at("2027-01-02T23:50:00Z", ended).reopensAt).toBe("2027-01-03T15:00:00.000Z");
    expect(at("2027-01-03T00:20:00Z", ended).accepting).toBe(false);
  });
  it("gives a busy branch more time", () => {
    const busy = branchNow({ ...row, branch_load: "very_busy" }, NOW);
    expect(busy.prepareMinutes).toBe(30);
    expect(busy.ops.prepare).toEqual([1800, 1920, 2100]);
  });
  it("refuses limits out of order, and ignores damaged settings", () => {
    const ok = (more: object) => operationsInput.safeParse({ ...DEFAULTS, ...more }).success;
    expect(ok({})).toBe(true);
    for (const bad of [
      { accept: [60, 45, 90] },
      { prepare: [600, 720, 720] },
      { collect: [-5, 10, 20] },
      { handover: [300, 480, 9000] },
      { busy: 30 },
      { hours: { opens: "18:00", closes: "18:00" } },
    ])
      expect(ok(bad)).toBe(false);
    expect(readOperations({ accept: "x" })).toEqual(DEFAULTS);
    expect(readOperations(null)).toEqual(DEFAULTS);
  });
  it("needs a reason for a pause", () => {
    const paused = { mode: "paused", minutes: 15, seen: null };
    expect(branchInput.safeParse({ ...paused, reason: " " }).success).toBe(false);
    expect(branchInput.safeParse({ ...paused, reason: "صيانة" }).success).toBe(true);
  });
});

it("is healthy only when everything works", () => {
  const good = { online: true, live: true, failed: false, age: 1000, took: 200 };
  expect(linkState(good)).toBe("live");
  expect(linkState({ ...good, online: false })).toBe("off");
  expect(linkState({ ...good, live: false })).toBe("again");
  expect(linkState({ ...good, failed: true })).toBe("again");
  expect(linkState({ ...good, age: 90_000 })).toBe("stale");
  expect(linkState({ ...good, took: 5000 })).toBe("weak");
});

describe("the timeline", () => {
  const closed = { created_at: ago(700), paid_at: ago(685), closed_at: ago(600) };
  const rejected = {
    ...order(1, { status: "rejected", payment_status: "refunded" }),
    ...closed,
    reject_reason: "الفرع مزدحم",
  };
  it("shows the time between steps and who did them", () => {
    const steps = timelineOf(rejected, [
      { event: "rejected", actor: "سارة", created_at: ago(600) },
      { event: "refund_failed", actor: "سارة", created_at: ago(598) },
      { event: "refunded", actor: "علي", created_at: ago(500) },
    ]);
    expect(steps.map((s) => [s.name, s.by, s.gap])).toEqual([
      ["أُنشئ الطلب", null, null],
      ["تأكد الدفع ووصل الطلب للفرع", null, 15],
      ["رُفض الطلب: الفرع مزدحم", "سارة", 85],
      ["طُلب استرداد المبلغ", null, 0],
      ["لم يكتمل الاسترداد", "سارة", 2],
      ["أُعيد المبلغ للعميل", "علي", 98],
    ]);
  });
  it("invents no time and no name for an old order", () => {
    expect(timelineOf(rejected, []).at(-1)).toMatchObject({ at: null, by: null, gap: null });
  });
});
