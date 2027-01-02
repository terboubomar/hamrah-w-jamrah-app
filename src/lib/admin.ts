import {
  AT_PICKUP,
  TO_CAR,
  isOwed,
  latinDigits,
  type MenuItem,
  type OrderLine,
  type OrderStatus,
  type PaymentStatus,
} from "./orders";

// Rules for the admin tabs. Pure code only, like orders.ts.

const DAY = 24 * 60 * 60_000;
// The branch works past midnight, so its day starts at 6:00 in Riyadh, which is 3:00 UTC.
const DAY_STARTS = 3 * 60 * 60_000;

/** When the branch day `days - 1` days ago started. */
export const periodStart = (days: number, now = Date.now()) =>
  new Date(Math.floor((now - DAY_STARTS) / DAY) * DAY + DAY_STARTS - (days - 1) * DAY);

/** Reads a price typed in riyals, in Arabic or Latin digits. Null when it is not one. */
export function toHalalas(typed: string): number | null {
  const text = latinDigits(typed.trim()).replace(/[٫,]/, ".");
  return /^\d{1,4}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : null;
}

/** What customers can buy. A sold-out item also leaves the offers that let customers pick it. */
export function sellable(items: (MenuItem & { is_active: boolean })[]): MenuItem[] {
  const gone = new Set(items.filter((i) => !i.is_active).map((i) => i.name));
  return items
    .filter((i) => i.is_active)
    .map(({ is_active: _, ...item }) => ({
      ...item,
      options: item.options.map((o) => ({
        ...o,
        choices: o.choices.filter((c) => !gone.has(c.name)),
      })),
    }))
    .filter((item) => item.options.every((o) => o.choices.length >= o.min));
}

export const ROLES = ["admin", "cashier", "agent"] as const;
export type Role = (typeof ROLES)[number];
export const roleNames: Record<Role, string> = {
  admin: "مدير",
  cashier: "كاشير",
  agent: "مركز الاتصال",
};

/** Staff without a written role are cashiers. A role this code does not know gets no access. */
export function readRole(value: unknown): Role | null {
  if (value === undefined || value === null) return "cashier";
  return ROLES.find((role) => role === value) ?? null;
}

export const riyadh = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString("ar-SA-u-nu-latn-ca-gregory", {
    timeZone: "Asia/Riyadh",
    ...options,
  });

export type Sale = {
  id: string;
  order_no: number;
  customer_name: string;
  customer_phone: string;
  fulfilment: "pickup" | "delivery";
  note: string | null;
  items: OrderLine[];
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_id: string | null;
  paid_at: string;
  /** When the customer took the order, or when it was rejected. */
  closed_at?: string | null;
};

export const isToCar = (order: Pick<Sale, "note">) => Boolean(order.note?.startsWith(TO_CAR));

/** The app starts the note with a line about the car when the branch brings the order out. */
export function splitCar(note: string | null) {
  const [first = "", ...rest] = note?.split("\n") ?? [];
  return first.startsWith(TO_CAR)
    ? { toCar: first, note: rest.join("\n") || null }
    : { toCar: null, note };
}

type Paid = Pick<Sale, "status" | "payment_status" | "payment_id">;

export function stateName(order: Paid) {
  const atPickup = order.payment_id === AT_PICKUP;
  if (order.status === "rejected" && atPickup) return "ملغي، لم يُدفع";
  if (order.status === "rejected")
    return order.payment_status === "refunded" ? "مرفوض، أُعيد المبلغ" : "مرفوض، لم يُعَد المبلغ";
  return { new: "جديد", accepted: "قيد التحضير", ready: "جاهز", collected: "مكتمل" }[order.status];
}

export function payName(order: Paid) {
  if (order.payment_status === "pending") return "بانتظار الدفع";
  if (order.payment_id !== AT_PICKUP) return "إلكتروني";
  if (order.status === "rejected") return "لم يُدفع";
  return order.status === "collected" ? "دُفع في الفرع" : "عند الاستلام";
}

export const orderTypes = {
  pickup: "استلام من الفرع",
  car: "استلام من السيارة",
  delivery: "توصيل",
};
export const typeName = (order: Pick<Sale, "fulfilment" | "note">) =>
  orderTypes[order.fulfilment === "delivery" ? "delivery" : isToCar(order) ? "car" : "pickup"];

/** An order to be paid at the branch becomes a sale when the customer collects it. */
const isSale = (o: Pick<Sale, "status" | "payment_id">) => o.status !== "rejected" && !isOwed(o);

/** When the money was taken. At the branch that is when the customer collects, maybe after 6:00 the next day. */
const moneyAt = (o: Pick<Sale, "status" | "payment_id" | "paid_at" | "closed_at">) =>
  (o.payment_id === AT_PICKUP && o.status === "collected" && o.closed_at) || o.paid_at;

/** Totals of paid orders. Rejected ones are counted apart, whether or not their refund has finished. */
export function summarise(orders: Sale[], days: number, now = Date.now()) {
  const sold = orders.filter(isSale);
  const revenue = sold.reduce((sum, o) => sum + o.total, 0);
  const delivery = sold.filter((o) => o.fulfilment === "delivery").length;
  const car = sold.filter(isToCar).length;

  const items = new Map<string, { name: string; quantity: number; total: number }>();
  for (const line of sold.flatMap((o) => o.items)) {
    const row = items.get(line.name) ?? { name: line.name, quantity: 0, total: 0 };
    row.quantity += line.quantity;
    row.total += line.total;
    items.set(line.name, row);
  }

  // Oldest first, and a day without sales still has its place.
  const daily = Array.from({ length: days }, (_, i) => ({
    day: periodStart(days - i, now).toISOString(),
    total: 0,
    count: 0,
  }));
  for (const order of sold) {
    const start = periodStart(1, Date.parse(moneyAt(order))).toISOString();
    const day = daily.find((d) => d.day === start);
    if (!day) continue;
    day.total += order.total;
    day.count++;
  }

  return {
    revenue,
    count: sold.length,
    average: sold.length ? Math.round(revenue / sold.length) : 0,
    completed: sold.filter((o) => o.status === "collected").length,
    delivery,
    car,
    pickup: sold.length - delivery - car,
    rejected: orders.filter((o) => o.status === "rejected").length,
    best: [...items.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 10),
    daily,
  };
}

/**
 * The period and the one before it, up to the same hour: this morning is compared with yesterday
 * morning, not with all of yesterday. Expects the orders of both periods.
 */
export function compare(orders: Sale[], days: number, now = Date.now()) {
  const start = periodStart(days, now).getTime();
  const within = (from: number, to: number) =>
    orders.filter((o) => Date.parse(moneyAt(o)) >= from && Date.parse(moneyAt(o)) < to);
  const { revenue, count, average, completed } = summarise(
    within(start - days * DAY, now - days * DAY),
    days,
    now,
  );
  return {
    ...summarise(within(start, Infinity), days, now),
    before: { revenue, count, average, completed },
  };
}

/** One row per phone number, latest buyer first. Expects the newest order first. */
export function customersOf(
  orders: Pick<
    Sale,
    "customer_name" | "customer_phone" | "status" | "payment_id" | "total" | "paid_at"
  >[],
) {
  const rows = new Map<
    string,
    { phone: string; name: string; count: number; total: number; last: string }
  >();
  for (const o of orders) {
    if (!isSale(o)) continue;
    const row = rows.get(o.customer_phone) ?? {
      phone: o.customer_phone,
      name: o.customer_name,
      count: 0,
      total: 0,
      last: o.paid_at,
    };
    row.count++;
    row.total += o.total;
    rows.set(o.customer_phone, row);
  }
  return [...rows.values()];
}

/** A file Excel opens. Customers type some of this text, so nothing in it may run as a formula. */
export function toCsv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const text =
      typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  };
  // The mark at the start makes Excel read Arabic correctly.
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
