import { describe, expect, it } from "vitest";

import { settledPayment, type Invoice } from "./moyasar.server";
import { paidPage } from "./paid-page";
import {
  OrderError,
  normalizePhone,
  callOrderInput,
  choicesAgain,
  orderInput,
  publicOrigin,
  orderNotice,
  priceCart,
  splitCalories,
  type MenuItem,
} from "./orders";

const id = "11111111-1111-4111-8111-111111111111";
const item: MenuItem = {
  id,
  category_id: id,
  name: "صنف تجريبي",
  description: null,
  price: 1500,
  image_url: null,
  options: [
    {
      id: "size",
      name: "الحجم",
      min: 1,
      max: 1,
      choices: [
        { id: "s", name: "صغير", price: 0 },
        { id: "l", name: "كبير", price: 500 },
      ],
    },
  ],
};
const line = (choiceIds: string[], quantity = 1) => [{ itemId: id, quantity, choiceIds }];

describe("priceCart", () => {
  it("uses menu prices and adds choices", () => {
    const { lines, subtotal } = priceCart(line(["size:l"], 3), [item]);
    expect(subtotal).toBe(6000);
    expect(lines[0]).toMatchObject({ unit_price: 2000, choices: ["كبير"] });
  });
  it("keeps the note of its own item, and leaves out an empty one", () => {
    const noted = ["بدون بصل", ""].flatMap((note) =>
      line(["size:s"]).map((entry) => ({ ...entry, note })),
    );
    const { lines } = priceCart(noted, [item]);
    expect(lines.map((l) => l.note)).toEqual(["بدون بصل", undefined]);
  });
  it.each([[[]], [["size:s", "size:l"]], [["size:x"]], [["size:s", "other:1"]]])(
    "refuses choices %j",
    (choices) => expect(() => priceCart(line(choices), [item])).toThrow(OrderError),
  );
  it("refuses an item that is not on the active menu", () => {
    expect(() => priceCart(line(["size:s"]), [])).toThrow("item_unavailable");
  });
});

describe("choicesAgain", () => {
  const two = (id: string) => ({ ...item.options[0]!, id });
  const combo = { ...item, options: [two("a"), two("b")] };
  it("finds past choices, also when two options use the same names", () => {
    expect(choicesAgain(["كبير", "كبير"], combo)).toEqual(["a:l", "b:l"]);
    expect(choicesAgain([], { ...item, options: [] })).toEqual([]);
  });
  it("gives up when a choice is gone or missing", () => {
    expect(choicesAgain(["وسط"], item)).toBeNull();
    expect(choicesAgain(["كبير"], combo)).toBeNull();
    expect(choicesAgain(["كبير"], { ...item, options: [] })).toBeNull();
  });
});

describe("orderNotice", () => {
  const order = {
    order_no: 1001,
    fulfilment: "pickup" as const,
    status: "accepted" as const,
    ready_minutes: 20,
    reject_reason: null,
    payment_id: "p",
  };
  it("tells the customer what changed", () => {
    expect(orderNotice(order)?.body).toContain("20 دقيقة");
    expect(orderNotice({ ...order, status: "ready" })?.body).toContain("من الفرع");
    expect(orderNotice({ ...order, status: "collected", fulfilment: "delivery" })?.title).toContain(
      "المندوب",
    );
    expect(orderNotice({ ...order, status: "rejected", reject_reason: "نفد" })?.body).toContain(
      "نفد",
    );
  });
  it("promises no refund when nothing was paid", () => {
    const refused = { ...order, status: "rejected" as const };
    expect(orderNotice(refused)?.body).toContain("المبلغ");
    expect(orderNotice({ ...refused, payment_id: "at_pickup" })?.body).not.toContain("المبلغ");
  });
  it("stays quiet when there is nothing to do", () => {
    expect(orderNotice({ ...order, status: "ready", fulfilment: "delivery" })).toBeNull();
    expect(orderNotice({ ...order, status: "collected" })).toBeNull();
  });
});

describe("orderInput", () => {
  const base = { requestId: id, name: "عمر", phone: "0512345678", items: line([]) };
  it("normalises Saudi mobile numbers", () => {
    for (const p of ["0512345678", "+966 51 234 5678", "٠٥١٢٣٤٥٦٧٨", "00966512345678"])
      expect(normalizePhone(p)).toBe("0512345678");
  });
  it("needs an address for delivery only", () => {
    expect(orderInput.safeParse({ ...base, fulfilment: "pickup" }).success).toBe(true);
    expect(orderInput.safeParse({ ...base, fulfilment: "delivery" }).success).toBe(false);
  });
  it("refuses bad quantities and phones", () => {
    const bad = { ...base, fulfilment: "pickup" };
    expect(orderInput.safeParse({ ...bad, items: line([], -1) }).success).toBe(false);
    expect(orderInput.safeParse({ ...bad, phone: "0123" }).success).toBe(false);
  });
});

describe("settledPayment", () => {
  const paid: Invoice = {
    id: "inv",
    status: "paid",
    amount: 2000,
    currency: "SAR",
    url: "",
    payments: [
      { id: "p0", status: "failed", amount: 2000 },
      { id: "p1", status: "paid", amount: 2000 },
    ],
  };
  it("accepts only a full payment in riyals", () => {
    expect(settledPayment(paid, 2000)).toBe("p1");
    expect(settledPayment(paid, 2500)).toBeNull();
    expect(settledPayment({ ...paid, currency: "USD" }, 2000)).toBeNull();
    expect(settledPayment({ ...paid, status: "initiated" }, 2000)).toBeNull();
  });
});

describe("splitCalories", () => {
  it("takes the last line off the description", () => {
    const split = splitCalories({ ...item, description: "وصف\n270 سعرة حرارية" });
    expect(split).toMatchObject({ description: "وصف", calories: 270 });
    expect(splitCalories({ ...item, description: "وصف" })).toMatchObject({
      description: "وصف",
      calories: null,
    });
    expect(splitCalories(item).calories).toBeNull();
  });
});

describe("paidPage", () => {
  const order = {
    orderNo: 1002,
    total: 4800,
    paymentStatus: "paid",
    paymentExpired: false,
    paymentUrl: null,
    fulfilment: "delivery" as const,
  };
  it("shows the order number, and says paid only when it is", () => {
    expect(paidPage(order, "t")).toMatch(/تم الدفع بنجاح[^]*1002[^]*48 ر.س/);
    const unpaid = paidPage(
      { ...order, paymentStatus: "pending", paymentUrl: 'https://x/"a' },
      "t",
    );
    expect(unpaid).toContain('href="https://x/&quot;a"');
    for (const page of [
      unpaid,
      paidPage({ ...order, paymentStatus: "pending", paymentExpired: true }),
      paidPage(null),
    ])
      expect(page).not.toContain("تم الدفع بنجاح");
  });
});

describe("phone orders", () => {
  const call = {
    requestId: id,
    name: "عميل",
    phone: "0500000000",
    fulfilment: "delivery",
    address: "القطيف، حي تجريبي",
    items: line([]),
  };
  it("takes payment at the branch for pickup only", () => {
    expect(callOrderInput.safeParse({ ...call, pay: "link" }).success).toBe(true);
    expect(callOrderInput.safeParse({ ...call, pay: "pickup" }).success).toBe(false);
    const pickup = { ...call, fulfilment: "pickup", pay: "pickup" };
    expect(callOrderInput.safeParse(pickup).success).toBe(true);
    expect(callOrderInput.safeParse({ ...pickup, pay: "free" }).success).toBe(false);
  });
  it("sends customers to an address that opens without a login", () => {
    const open = `https://project--${id}-dev.lovable.app`;
    expect(publicOrigin(`https://id-preview--${id}.lovable.app/_serverFn/x`)).toBe(open);
    expect(publicOrigin(`${open}/api`)).toBe(open);
    expect(publicOrigin("https://hamrah.example/x")).toBe("https://hamrah.example");
  });
});
