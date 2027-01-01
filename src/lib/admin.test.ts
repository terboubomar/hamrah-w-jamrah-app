import { describe, expect, it } from "vitest";

import {
  compare,
  customersOf,
  payName,
  periodStart,
  readRole,
  sellable,
  splitCar,
  stateName,
  summarise,
  toCsv,
  toHalalas,
  type Sale,
} from "./admin";
import { joinCalories, splitCalories, type MenuItem } from "./orders";

const item = (name: string, is_active: boolean, choices: string[] = []) =>
  ({
    name,
    is_active,
    options: choices.length
      ? [{ id: "a", min: 1, max: 1, choices: choices.map((c) => ({ id: c, name: c, price: 0 })) }]
      : [],
  }) as unknown as MenuItem & { is_active: boolean };

describe("admin rules", () => {
  it("names the payment of an order to be paid at the branch", () => {
    const order = { status: "ready", payment_status: "paid", payment_id: "at_pickup" } as const;
    expect(payName(order)).toBe("عند الاستلام");
    expect(payName({ ...order, status: "collected" })).toBe("دُفع في الفرع");
    expect(stateName({ ...order, status: "rejected" })).toBe("ملغي، لم يُدفع");
    expect(payName({ ...order, payment_id: "p" })).toBe("إلكتروني");
  });
  it("splits the car from the customer's own note", () => {
    const car = "استلام من السيارة: كامري، لوحة 1";
    expect(splitCar(`${car}\nبسرعة`)).toEqual({ toCar: car, note: "بسرعة" });
    expect(splitCar(car)).toEqual({ toCar: car, note: null });
    expect(splitCar("بسرعة")).toEqual({ toCar: null, note: "بسرعة" });
  });
  it("starts the branch day at 6:00 in Riyadh", () => {
    // 2:00 after midnight on 2 January still belongs to the evening of the 1st.
    const night = Date.parse("2027-01-02T02:00:00+03:00");
    expect(periodStart(1, night)).toEqual(new Date("2027-01-01T06:00:00+03:00"));
    expect(periodStart(7, night)).toEqual(new Date("2026-12-26T06:00:00+03:00"));
    expect(periodStart(1, Date.parse("2027-01-02T06:00:00+03:00"))).toEqual(
      new Date("2027-01-02T06:00:00+03:00"),
    );
  });
  it("reads typed prices", () => {
    expect(["16.50", "١٦٫٥", "9", " 3,5 "].map(toHalalas)).toEqual([1650, 1650, 900, 350]);
    expect(["", "abc", "-5", "1.234", "99999"].map(toHalalas)).toEqual(Array(5).fill(null));
  });
  it("takes sold-out items out of the menu and its offers", () => {
    const menu = [
      item("كباب", false),
      item("أوصال", true),
      item("كومبو", true, ["كباب", "أوصال"]),
      item("عرض الكباب", true, ["كباب"]),
    ];
    const shown = sellable(menu);
    expect(shown.map((i) => i.name)).toEqual(["أوصال", "كومبو"]);
    expect(shown[1]?.options[0]?.choices.map((c) => c.name)).toEqual(["أوصال"]);
  });
  it("keeps calories through an edit", () => {
    const saved = { ...item("صنف", true), description: joinCalories("وصف", 265) };
    expect(splitCalories(saved)).toMatchObject({ description: "وصف", calories: 265 });
    expect(joinCalories("وصف", null)).toBe("وصف");
    expect(splitCalories({ ...saved, description: joinCalories("", 90) })).toMatchObject({
      description: "",
      calories: 90,
    });
  });
  const now = Date.parse("2027-01-02T02:00:00+03:00");
  const order = (total: number, more: Partial<Sale> = {}) =>
    ({
      total,
      status: "collected",
      fulfilment: "pickup",
      note: null,
      customer_phone: "0500000001",
      customer_name: "عميل",
      paid_at: "2027-01-01T20:00:00+03:00",
      items: [{ name: "صاج", quantity: 1, total }],
      ...more,
    }) as Sale;

  it("adds up the dashboard without rejected orders", () => {
    const result = summarise(
      [
        // After midnight, still the same branch day.
        order(1000, { paid_at: "2027-01-02T01:00:00+03:00" }),
        order(2000, { status: "new", note: "استلام من السيارة: كامري، لوحة 1" }),
        order(3000, { fulfilment: "delivery", paid_at: "2026-12-31T20:00:00+03:00" }),
        order(9000, { status: "rejected" }),
      ],
      3,
      now,
    );
    expect(result).toMatchObject({
      revenue: 6000,
      count: 3,
      average: 2000,
      completed: 2,
      delivery: 1,
      car: 1,
      pickup: 1,
      rejected: 1,
      best: [{ name: "صاج", quantity: 3, total: 6000 }],
    });
    expect(result.daily.map((d) => [d.total, d.count])).toEqual([
      [0, 0],
      [3000, 1],
      [3000, 2],
    ]);
    expect(summarise([], 1, now).average).toBe(0);
  });
  it("compares with the period before, up to the same hour", () => {
    const at = (total: number, paid_at: string) => order(total, { paid_at });
    const result = compare(
      [
        at(3000, "2027-01-01T20:00:00+03:00"),
        at(1000, "2026-12-31T20:00:00+03:00"),
        // Yesterday, but later than it is now.
        at(9000, "2027-01-01T03:00:00+03:00"),
        at(9000, "2026-12-31T05:00:00+03:00"),
      ],
      1,
      now,
    );
    expect(result).toMatchObject({ revenue: 3000, before: { revenue: 1000, count: 1 } });
  });
  it("groups customers by phone", () => {
    const rows = [
      order(1000, { customer_name: "الاسم الجديد" }),
      order(500),
      order(9000, { status: "rejected" }),
      order(700, { customer_phone: "0500000002" }),
    ];
    expect(customersOf(rows)).toMatchObject([
      { phone: "0500000001", name: "الاسم الجديد", count: 2, total: 1500 },
      { phone: "0500000002", count: 1, total: 700 },
    ]);
  });
  it("writes a spreadsheet that cannot run formulas", () => {
    expect(toCsv([["=1+1", 'قال "نعم"', 5]])).toBe('\uFEFF"\'=1+1","قال ""نعم""","5"');
  });
  it("gives no access to a role it does not know", () => {
    expect([undefined, "admin", "cashier", "agent", "owner", "", 1].map(readRole)).toEqual([
      "cashier",
      "admin",
      "cashier",
      "agent",
      null,
      null,
      null,
    ]);
  });
  it("counts an order paid at the branch only once it is collected", () => {
    const at = (status: Sale["status"]) => order(1000, { status, payment_id: "at_pickup" });
    const all = [at("new"), at("ready"), at("rejected"), at("collected")];
    expect(summarise(all, 1, now)).toMatchObject({ revenue: 1000, count: 1, rejected: 1 });
    expect(customersOf(all)[0]).toMatchObject({ count: 1, total: 1000 });
  });
});
