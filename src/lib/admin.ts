import type { MenuItem, OrderLine, OrderStatus, PaymentStatus } from "./orders";

// Rules for the admin tabs. Pure code only, like orders.ts.

const DAY = 24 * 60 * 60_000;
// The branch works past midnight, so its day starts at 6:00 in Riyadh, which is 3:00 UTC.
const DAY_STARTS = 3 * 60 * 60_000;

/** When the branch day `days - 1` days ago started. */
export const periodStart = (days: number, now = Date.now()) =>
  new Date(Math.floor((now - DAY_STARTS) / DAY) * DAY + DAY_STARTS - (days - 1) * DAY);

/** Reads a price typed in riyals, in Arabic or Latin digits. Null when it is not one. */
export function toHalalas(typed: string): number | null {
  const text = typed
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫,]/, ".");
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

export type Sale = {
  order_no: number;
  customer_name: string;
  customer_phone: string;
  fulfilment: "pickup" | "delivery";
  items: OrderLine[];
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  paid_at: string;
};

/** Totals of paid orders. Rejected ones are counted apart, whether or not their refund has finished. */
export function summarise(orders: Sale[]) {
  const sold = orders.filter((o) => o.status !== "rejected");
  const revenue = sold.reduce((sum, o) => sum + o.total, 0);
  const items = new Map<string, { name: string; quantity: number; total: number }>();
  for (const line of sold.flatMap((o) => o.items)) {
    const row = items.get(line.name) ?? { name: line.name, quantity: 0, total: 0 };
    row.quantity += line.quantity;
    row.total += line.total;
    items.set(line.name, row);
  }
  return {
    revenue,
    count: sold.length,
    average: sold.length ? Math.round(revenue / sold.length) : 0,
    delivery: sold.filter((o) => o.fulfilment === "delivery").length,
    rejected: orders.length - sold.length,
    best: [...items.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 10),
  };
}
