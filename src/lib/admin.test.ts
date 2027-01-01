import { describe, expect, it } from "vitest";

import { periodStart, sellable, summarise, toHalalas, type Sale } from "./admin";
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
  it("leaves rejected orders out of the sales", () => {
    const order = (total: number, status: string, quantity = 1) =>
      ({ total, status, fulfilment: "pickup", items: [{ name: "صاج", quantity, total }] }) as Sale;
    expect(
      summarise([order(1000, "collected", 2), order(2000, "new"), order(9000, "rejected")]),
    ).toEqual({
      revenue: 3000,
      count: 2,
      average: 1500,
      delivery: 0,
      rejected: 1,
      best: [{ name: "صاج", quantity: 3, total: 3000 }],
    });
    expect(summarise([]).average).toBe(0);
  });
});
