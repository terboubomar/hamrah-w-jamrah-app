import { z } from "zod";

// Shared order rules. Pure code only: no database, no secrets. Money is in halalas.

export type MenuChoice = { id: string; name: string; price: number };
export type MenuOption = {
  id: string;
  name: string;
  min: number;
  max: number;
  choices: MenuChoice[];
};
export type MenuItem = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  options: MenuOption[];
};

export type OrderLine = {
  item_id: string;
  name: string;
  quantity: number;
  choices: string[];
  note?: string;
  unit_price: number;
  total: number;
};

/** The app starts the note with this when the branch brings the order out to a car. */
export const TO_CAR = "استلام من السيارة: ";

export type OrderStatus = "new" | "accepted" | "ready" | "collected" | "rejected";
/**
 * In `payment_id` when the customer pays at the branch. `payment_status` is then "paid" from the start,
 * because the database lets the branch work on no other order.
 * shortcut: a word in an existing column; give it a payment_status of its own at the next database change.
 */
export const AT_PICKUP = "at_pickup";
/** The branch still has to take the money. */
export const isOwed = (o: { payment_id: string | null; status: OrderStatus }) =>
  o.payment_id === AT_PICKUP && o.status !== "collected" && o.status !== "rejected";

/**
 * In `payment_id` while the call center keeps an unfinished order for later. It was never sent, so it stays "pending".
 * shortcut: a word in an existing column, like AT_PICKUP; give held orders a table at the next database change.
 */
export const HELD = { link: "held_link", pickup: "held_pickup" };

/** The SMS a caller gets. Moyasar closes the link 20 minutes after the order. See createInvoice. */
export const LINK_MINUTES = 20;
export const linkText = (o: { orderNo: number; total: number; paymentUrl: string }) =>
  `حمرة وجمرة: ادفع ${formatSar(o.total)} ر.س خلال ${LINK_MINUTES} دقيقة من طلبك رقم ${o.orderNo}:\n${o.paymentUrl}`;

export type PaymentStatus = "pending" | "paid" | "refunded" | "refund_failed";

export const latinDigits = (text: string) =>
  text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

/** Turns Arabic digits, spaces and a +966 prefix into the 05xxxxxxxx form. */
export function normalizePhone(input: string): string {
  const digits = latinDigits(input)
    .replace(/\D/g, "")
    .replace(/^(?:00)?966/, "");
  return digits.startsWith("5") ? `0${digits}` : digits;
}

const phoneNumber = z
  .string()
  .max(30)
  .transform(normalizePhone)
  .pipe(z.string().regex(/^05\d{8}$/));

export const signInPhone = z.object({ phone: phoneNumber });
export const signInCode = z.object({ phone: phoneNumber, code: z.string().regex(/^\d{6}$/) });

export const orderInput = z
  .object({
    requestId: z.uuid(),
    name: z.string().trim().min(1).max(60),
    phone: phoneNumber,
    session: z.string().max(200).optional(),
    fulfilment: z.enum(["pickup", "delivery"]),
    address: z.string().trim().max(300).optional(),
    note: z.string().trim().max(300).optional(),
    items: z
      .array(
        z.object({
          itemId: z.uuid(),
          quantity: z.number().int().min(1).max(20),
          choiceIds: z.array(z.string().max(60)).max(30).default([]),
          note: z.string().trim().max(140).optional(),
        }),
      )
      .min(1)
      .max(30),
  })
  .refine((o) => o.fulfilment === "pickup" || (o.address?.length ?? 0) >= 5, { path: ["address"] });

export type OrderInput = z.infer<typeof orderInput>;

/** An order taken on the phone. */
export const callOrderInput = orderInput
  .and(z.object({ pay: z.enum(["link", "pickup"]) }))
  .refine((o) => o.pay === "link" || o.fulfilment === "pickup", { path: ["pay"] });

/** The panel's preview address asks for a Lovable login, so customers get the project's open address. */
export function publicOrigin(url: string) {
  const { origin, hostname } = new URL(url);
  const id = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(hostname)?.[0];
  return id && !hostname.startsWith("project--")
    ? `https://project--${id}-dev.lovable.app`
    : origin;
}

/** An error whose code is safe to send to the customer's phone. */
export class OrderError extends Error {
  constructor(
    public code: string,
    public httpStatus = 409,
  ) {
    super(code);
  }
}

/** Prices the cart from the live menu. Prices sent by the phone are never used. */
export function priceCart(cart: OrderInput["items"], menu: MenuItem[]) {
  const lines: OrderLine[] = cart.map((entry) => {
    const item = menu.find((m) => m.id === entry.itemId);
    if (!item) throw new OrderError("item_unavailable");

    const wanted = new Set(entry.choiceIds);
    const choices: MenuChoice[] = [];
    for (const option of item.options) {
      const picked = option.choices.filter((c) => wanted.delete(`${option.id}:${c.id}`));
      if (picked.length < option.min || picked.length > option.max)
        throw new OrderError("invalid_choices");
      choices.push(...picked);
    }
    if (wanted.size > 0) throw new OrderError("invalid_choices");

    const unit = item.price + choices.reduce((sum, c) => sum + c.price, 0);
    return {
      item_id: item.id,
      name: item.name,
      quantity: entry.quantity,
      choices: choices.map((c) => c.name),
      ...(entry.note ? { note: entry.note } : {}),
      unit_price: unit,
      total: unit * entry.quantity,
    };
  });
  return { lines, subtotal: lines.reduce((sum, l) => sum + l.total, 0) };
}

/** The `option:choice` ids of a past line on today's menu. Null when a choice is gone or a new one is needed. */
export function choicesAgain(names: string[], item: MenuItem): string[] | null {
  // Receipts list the choices option by option, and two options may use the same names.
  const left = [...names];
  const ids: string[] = [];
  for (const option of item.options) {
    const picked = new Set<string>();
    while (picked.size < option.max) {
      const next = option.choices.find((c) => c.name === left[0] && !picked.has(c.id));
      if (!next) break;
      picked.add(next.id);
      left.shift();
    }
    if (picked.size < option.min) return null;
    ids.push(...[...picked].map((id) => `${option.id}:${id}`));
  }
  return left.length ? null : ids;
}

/** Calories are kept as the last line of the description until menu_items has a column for them. */
export function splitCalories(item: MenuItem): MenuItem & { calories: number | null } {
  const found = /\n(\d+) سعرة حرارية$/.exec(item.description ?? "");
  if (!found) return { ...item, calories: null };
  return {
    ...item,
    description: item.description!.slice(0, found.index),
    calories: Number(found[1]),
  };
}

/** Undoes `splitCalories` when the description is edited. */
export const joinCalories = (description: string, calories: number | null) =>
  calories ? `${description}\n${calories} سعرة حرارية` : description;

/** The notification for each cashier action, or null when the customer has nothing to do or learn. */
export function orderNotice(order: {
  order_no: number;
  fulfilment: "pickup" | "delivery";
  status: OrderStatus;
  ready_minutes: number | null;
  reject_reason: string | null;
  payment_id: string | null;
}): { title: string; body: string } | null {
  const number = `طلب رقم ${order.order_no}`;
  const delivery = order.fulfilment === "delivery";
  switch (order.status) {
    case "accepted":
      return {
        title: "طلبك قيد التحضير",
        body: order.ready_minutes
          ? `${number} يجهز خلال ${order.ready_minutes} دقيقة تقريبًا.`
          : `بدأنا تحضير ${number}.`,
      };
    case "ready":
      return delivery ? null : { title: "طلبك جاهز", body: `استلم ${number} من الفرع.` };
    case "collected":
      // For delivery the cashier marks this when the courier takes the order.
      return delivery ? { title: "طلبك مع المندوب", body: `${number} في الطريق إليك.` } : null;
    case "rejected":
      return {
        title: "اعتذر الفرع عن طلبك",
        body: `${order.reject_reason ? `السبب: ${order.reject_reason}. ` : ""}${order.payment_id === AT_PICKUP ? "" : "افتح التطبيق لمتابعة إعادة المبلغ."}`.trim(),
      };
    default:
      return null;
  }
}

/** Which states an order may come from for each cashier action. */
export const allowedFrom: Record<Exclude<OrderStatus, "new">, OrderStatus[]> = {
  accepted: ["new"],
  ready: ["accepted"],
  collected: ["ready"],
  rejected: ["new", "accepted"],
};

export function formatSar(halalas: number): string {
  return (halalas / 100).toFixed(2).replace(/\.00$/, "");
}
