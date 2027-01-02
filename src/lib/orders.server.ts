import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { sellable } from "./admin";
import { branchColumns, branchNow, type BranchInput, type BranchRow } from "./operations";
import {
  createInvoice,
  getInvoice,
  isConfigured,
  isTestMode,
  refundInFull,
  settledPayment,
} from "./moyasar.server";
import { isPushReady, isSmsReady, sendPush, sendSms } from "./onesignal.server";
import { isSignInReady, sessionPhone } from "./sign-in.server";
import {
  AT_PICKUP,
  HELD,
  LINK_MINUTES,
  OrderError,
  allowedFrom,
  linkText,
  orderNotice,
  priceCart,
  splitCalories,
  type MenuItem,
  type OrderInput,
  type OrderLine,
  type OrderStatus,
  type PaymentStatus,
} from "./orders";

// The generated types know these tables only after Lovable applies database/schema.sql.
export const db = supabaseAdmin as unknown as SupabaseClient;

export type OrderRow = {
  id: string;
  order_no: number;
  access_token: string;
  customer_name: string;
  customer_phone: string;
  fulfilment: "pickup" | "delivery";
  delivery_address: string | null;
  note: string | null;
  items: OrderLine[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  invoice_id: string | null;
  invoice_url: string | null;
  payment_id: string | null;
  reject_reason: string | null;
  created_at: string;
  paid_at: string | null;
  accepted_at: string | null;
  ready_at: string | null;
  closed_at: string | null;
};

type Settings = BranchRow & { delivery_enabled: boolean; delivery_fee: number };

export function must<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new OrderError("not_found", 404);
  return result.data;
}

export async function loadMenu() {
  const [settings, categories, items] = await Promise.all([
    // Every column, because the branch modes are not in the database yet. See database/operations.sql.
    db.from("store_settings").select("*").single(),
    db.from("menu_categories").select("id, name").eq("is_active", true).order("sort"),
    db
      .from("menu_items")
      .select("id, category_id, name, description, price, image_url, options, is_active")
      .order("sort"),
  ]);
  const shown = must(categories) as { id: string; name: string }[];
  const ids = new Set(shown.map((c) => c.id));
  const row = must(settings) as Settings;
  const branch = branchNow(row);
  return {
    // Customers read this. Who paused the branch and why stays inside.
    settings: {
      is_open: branch.accepting,
      delivery_enabled: row.delivery_enabled,
      delivery_fee: row.delivery_fee,
      reopens_at: branch.reopensAt,
      /** Only on a busy branch: what to tell customers about the wait. */
      busy_minutes: branch.load === "normal" ? null : branch.prepareMinutes,
    },
    categories: shown,
    items: sellable(must(items) as (MenuItem & { is_active: boolean })[])
      .filter((i) => ids.has(i.category_id))
      .map(splitCalories),
    paymentReady: isConfigured(),
    testMode: isTestMode(),
    signIn: isSignInReady(),
  };
}

/** What an order stores, priced from the menu as it is now. */
function orderColumns(input: OrderInput, menu: Awaited<ReturnType<typeof loadMenu>>) {
  const delivery = input.fulfilment === "delivery";
  const { lines, subtotal } = priceCart(input.items, menu.items);
  const fee = delivery ? menu.settings.delivery_fee : 0;
  return {
    request_id: input.requestId,
    customer_name: input.name,
    customer_phone: input.phone,
    fulfilment: input.fulfilment,
    delivery_address: delivery ? input.address : null,
    note: input.note || null,
    items: lines,
    subtotal,
    delivery_fee: fee,
    total: subtotal + fee,
  };
}

/** `pay` is set when the call center places the order. */
export async function placeOrder(input: OrderInput, origin: string, pay?: "link" | "pickup") {
  const existing = await db
    .from("orders")
    .select("*")
    .eq("request_id", input.requestId)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  let order = existing.data as OrderRow | null;

  if (!order) {
    const menu = await loadMenu();
    if (!menu.settings.is_open) throw new OrderError("store_closed");
    if (pay !== "pickup" && !menu.paymentReady) throw new OrderError("payment_unavailable", 503);
    if (!pay && menu.signIn && (await sessionPhone(input.session)) !== input.phone)
      throw new OrderError("sign_in_required", 401);
    const delivery = input.fulfilment === "delivery";
    if (delivery && !menu.settings.delivery_enabled) throw new OrderError("delivery_unavailable");

    const since = new Date(Date.now() - 15 * 60_000).toISOString();
    const recent = await db
      .from("orders")
      .select("id")
      .eq("customer_phone", input.phone)
      .eq("payment_status", "pending")
      // Held orders asked nobody to pay.
      .is("payment_id", null)
      .gte("created_at", since);
    if ((must(recent) as unknown[]).length >= 5) throw new OrderError("too_many_attempts", 429);

    const columns = orderColumns(input, menu);
    // Moyasar's smallest payment is 1 SAR.
    if (columns.total < 100) throw new OrderError("amount_too_small");
    const inserted = await db
      .from("orders")
      .insert({
        ...columns,
        ...(pay === "pickup" && {
          payment_status: "paid",
          payment_id: AT_PICKUP,
          paid_at: new Date().toISOString(),
        }),
      })
      .select("*")
      .single();
    order = must(inserted) as OrderRow;
  }

  if (!order.invoice_url && order.payment_id !== AT_PICKUP) {
    const invoice = await createInvoice({
      amount: order.total,
      description: `حمرة وجمرة - طلب ${order.order_no}`,
      origin,
      orderId: order.id,
      token: order.access_token,
      byPhone: Boolean(pay),
    });
    // Moyasar's own link opens the payment page in English.
    const url = new URL(invoice.url);
    url.searchParams.set("lang", "ar");
    must(
      await db
        .from("orders")
        .update({ invoice_id: invoice.id, invoice_url: url.href })
        .eq("id", order.id)
        .select("id")
        .single(),
    );
    order.invoice_url = url.href;
  }
  return { token: order.access_token, orderNo: order.order_no, paymentUrl: order.invoice_url };
}

/** Keeps an unfinished phone order where every agent can continue it. */
export async function holdOrder(input: OrderInput, pay: "link" | "pickup") {
  const held = await db
    .from("orders")
    .upsert(
      { ...orderColumns(input, await loadMenu()), payment_id: HELD[pay] },
      { onConflict: "request_id", ignoreDuplicates: true },
    );
  if (held.error) throw new Error(held.error.message);
}

/** Hands a held order to one agent and removes it from the list, so two agents cannot both send it. */
export async function takeHeldOrder(id: string) {
  const taken = await db
    .from("orders")
    .delete()
    .eq("id", id)
    .eq("payment_status", "pending")
    .in("payment_id", Object.values(HELD))
    .select("*")
    .maybeSingle();
  if (taken.error) throw new Error(taken.error.message);
  const order = taken.data as OrderRow | null;
  return (
    order && {
      name: order.customer_name,
      phone: order.customer_phone,
      fulfilment: order.fulfilment,
      address: order.delivery_address ?? "",
      note: order.note ?? "",
      items: order.items,
      pay: order.payment_id === HELD.pickup ? ("pickup" as const) : ("link" as const),
    }
  );
}

/** Texts the payment link to the number on the order. "off" until an SMS sender is set up. */
export async function textLink(orderNo: number): Promise<"sent" | "failed" | "off"> {
  if (!isSmsReady()) return "off";
  const order = must(
    await db
      .from("orders")
      .select("*")
      .eq("order_no", orderNo)
      .eq("payment_status", "pending")
      .not("invoice_url", "is", null)
      .gte("created_at", new Date(Date.now() - LINK_MINUTES * 60_000).toISOString())
      .maybeSingle(),
  ) as OrderRow;
  try {
    await sendSms(
      order.customer_phone,
      linkText({ orderNo, total: order.total, paymentUrl: order.invoice_url! }),
    );
    return "sent";
  } catch (error) {
    console.error("payment link SMS failed", orderNo, error);
    return "failed";
  }
}

/** Asks Moyasar whether this order was paid. What the phone or a callback claims is never trusted. */
async function confirmPayment(order: OrderRow): Promise<{ order: OrderRow; expired: boolean }> {
  if (order.payment_status !== "pending" || !order.invoice_id) return { order, expired: false };
  const invoice = await getInvoice(order.invoice_id);
  const paymentId = settledPayment(invoice, order.total);
  if (!paymentId) {
    return { order, expired: ["expired", "canceled", "voided"].includes(invoice.status) };
  }
  const pay = (more: { test?: boolean }) =>
    db
      .from("orders")
      .update({
        payment_status: "paid",
        payment_id: paymentId,
        paid_at: new Date().toISOString(),
        ...more,
      })
      .eq("id", order.id)
      .eq("payment_status", "pending")
      .select("*")
      .maybeSingle();
  // Payments with the test key never count as sales once the live key is in use.
  let updated = await pay({ test: isTestMode() });
  // Until database/reports.sql is applied there is no such column, and the payment must still be saved.
  if (updated.error && ["42703", "PGRST204"].includes(updated.error.code)) updated = await pay({});
  if (updated.error) throw new Error(updated.error.message);
  return {
    order: (updated.data as OrderRow | null) ?? { ...order, payment_status: "paid" },
    expired: false,
  };
}

function customerView(order: OrderRow, expired: boolean) {
  return {
    orderNo: order.order_no,
    status: order.status,
    paymentStatus: order.payment_status,
    payAtPickup: order.payment_id === AT_PICKUP,
    paymentExpired: expired,
    paymentUrl: order.payment_status === "pending" && !expired ? order.invoice_url : null,
    fulfilment: order.fulfilment,
    items: order.items,
    deliveryFee: order.delivery_fee,
    total: order.total,
    rejectReason: order.reject_reason,
    times: {
      new: order.paid_at,
      accepted: order.accepted_at,
      ready: order.ready_at,
      collected: order.status === "collected" ? order.closed_at : null,
    },
    // Named by order, not by phone number: anyone can type a number, only this phone holds the order.
    pushId: isPushReady() && order.payment_status !== "pending" ? order.id : null,
  };
}

export async function getOrderForCustomer(token: string) {
  const found = must(
    await db.from("orders").select("*").eq("access_token", token).maybeSingle(),
  ) as OrderRow;
  const { order, expired } = await confirmPayment(found);
  return customerView(order, expired);
}

/** A customer's paid orders from any phone. Only a number confirmed by SMS opens them. */
export async function getOrdersForSession(session: string) {
  const phone = await sessionPhone(session);
  if (!phone) throw new OrderError("sign_in_required", 401);
  const found = must(
    await db
      .from("orders")
      .select("*")
      .eq("customer_phone", phone)
      .in("payment_status", ["paid", "refunded", "refund_failed"])
      .order("created_at", { ascending: false })
      .limit(40),
  ) as OrderRow[];
  return { orders: found.map((o) => ({ token: o.access_token, ...customerView(o, false) })) };
}

export async function confirmByInvoice(invoiceId: string) {
  const found = await db.from("orders").select("*").eq("invoice_id", invoiceId).maybeSingle();
  if (found.error) throw new Error(found.error.message);
  if (found.data) await confirmPayment(found.data as OrderRow);
}

/** Finds orders that were paid while the customer's app was closed and Moyasar's callback never came. */
export async function confirmRecentPayments() {
  const since = new Date(Date.now() - 60 * 60_000).toISOString();
  const pending = must(
    await db
      .from("orders")
      .select("*")
      .eq("payment_status", "pending")
      .not("invoice_id", "is", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20),
  ) as OrderRow[];
  const results = await Promise.allSettled(pending.map(confirmPayment));
  for (const result of results)
    if (result.status === "rejected") console.error("payment check failed", result.reason);
  return {
    paid: results.filter((r) => r.status === "fulfilled" && r.value.order.payment_status === "paid")
      .length,
  };
}

/** A failed notification never blocks the cashier. The order screen shows every update anyway. */
async function notify(order: OrderRow) {
  const notice = orderNotice(order);
  if (!notice || !isPushReady()) return;
  try {
    await sendPush(order.id, { ...notice, data: { order: order.access_token } });
  } catch (error) {
    console.error("notification failed", order.order_no, error);
  }
}

/**
 * Who did what, for the order's history. The order itself is already saved, so a failure here stops nothing.
 * shortcut: not in one transaction with the order; use a database trigger if a gap in the history ever matters.
 */
async function record(
  order_id: string,
  event: Exclude<OrderStatus, "new"> | "refunded" | "refund_failed",
  actor: string,
) {
  const { error } = await db.from("order_events").insert({ order_id, event, actor });
  // Until database/operations.sql is applied there is no such table.
  if (error && !["42P01", "PGRST205"].includes(error.code))
    console.error("order event not saved", order_id, event, error.message);
}

async function refund(order: OrderRow, by: string) {
  // Nothing was taken, so there is nothing to give back.
  let ok = order.payment_id === AT_PICKUP;
  try {
    ok ||= order.payment_id !== null && (await refundInFull(order.payment_id));
  } catch (error) {
    console.error("refund failed", order.order_no, error);
  }
  const payment_status = ok ? "refunded" : "refund_failed";
  // Two refunds at once: the one that failed must not hide the one that worked.
  const saved = await db
    .from("orders")
    .update({ payment_status })
    .eq("id", order.id)
    .neq("payment_status", "refunded")
    .select("id");
  if (saved.error) throw new Error(saved.error.message);
  if (order.payment_id !== AT_PICKUP && saved.data.length)
    await record(order.id, payment_status, by);
  return { refunded: ok || !saved.data.length };
}

export async function moveOrder(
  input: { id: string; to: Exclude<OrderStatus, "new">; reason?: string },
  by: string,
) {
  const now = new Date().toISOString();
  const changes = {
    accepted: { accepted_at: now },
    ready: { ready_at: now },
    collected: { closed_at: now },
    rejected: { closed_at: now, reject_reason: input.reason ?? null },
  }[input.to];
  // The state check is part of the update, so two cashiers cannot both act on one order.
  const update = db
    .from("orders")
    .update({ status: input.to, ...changes })
    .eq("id", input.id)
    .eq("payment_status", "paid");
  const from = allowedFrom[input.to];
  // Someone who pays at the branch may never come, so their ready order can still be called off.
  const allowed =
    input.to === "rejected"
      ? update.or(`status.in.(${from.join()}),and(status.eq.ready,payment_id.eq.${AT_PICKUP})`)
      : update.in("status", from);
  const updated = await allowed.select("*").maybeSingle();
  if (updated.error) throw new Error(updated.error.message);
  if (!updated.data) throw new Error("order_changed");
  const order = updated.data as OrderRow;
  const [result] = await Promise.all([
    input.to === "rejected" ? refund(order, by) : { refunded: false },
    notify(order),
    record(order.id, input.to, by),
  ]);
  return result;
}

export async function retryRefund(id: string, by: string) {
  const order = must(
    await db
      .from("orders")
      .select("*")
      .eq("id", id)
      .eq("status", "rejected")
      .in("payment_status", ["paid", "refund_failed"])
      .maybeSingle(),
  ) as OrderRow;
  return refund(order, by);
}

export async function setStoreOpen(isOpen: boolean) {
  must(
    await db
      .from("store_settings")
      .update({ is_open: isOpen })
      .eq("id", true)
      .select("id")
      .single(),
  );
}

/** Two devices at once: the second sees what the first decided instead of undoing it. */
export async function setBranch(input: BranchInput, by: string) {
  const update = db.from("store_settings").update(branchColumns(input, by)).eq("id", true);
  const saved = await (
    input.seen ? update.eq("branch_at", input.seen) : update.is("branch_at", null)
  ).select("id");
  if (saved.error) throw new Error(saved.error.message);
  if (!saved.data.length) throw new Error("branch_changed");
}
