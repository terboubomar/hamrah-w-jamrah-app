import { customersOf, periodStart, sellable, summarise, type Sale } from "./admin";
import { isTestMode } from "./moyasar.server";
import { joinCalories, normalizePhone, splitCalories, TO_CAR, type MenuItem } from "./orders";
import { db, must } from "./orders.server";

/** `app_metadata` can only be written with the service role, so a user cannot make themselves an admin. */
export async function isAdmin(userId: string) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw new Error(error.message);
  return data.user.app_metadata["role"] === "admin";
}

export async function assertAdmin(userId: string) {
  if (!(await isAdmin(userId))) throw new Error("not_admin");
}

/** The whole menu, with what is sold out. */
export async function loadFullMenu() {
  const [categories, items] = await Promise.all([
    db.from("menu_categories").select("id, name, is_active").order("sort"),
    db
      .from("menu_items")
      .select("id, category_id, name, description, price, image_url, options, is_active")
      .order("sort"),
  ]);
  const all = must(items) as (MenuItem & { is_active: boolean })[];
  const shown = new Set(sellable(all).map((i) => i.id));
  return {
    categories: must(categories) as { id: string; name: string; is_active: boolean }[],
    items: all.map((item) => {
      const { description, calories } = splitCalories(item);
      const { id, category_id, name, price, image_url, is_active } = item;
      // An offer is stopped by itself when nothing is left to pick in it.
      const stopped = is_active && !shown.has(id);
      return { id, category_id, name, price, image_url, is_active, description, calories, stopped };
    }),
  };
}

export async function setItemAvailable(id: string, available: boolean) {
  must(
    await db.from("menu_items").update({ is_active: available }).eq("id", id).select("id").single(),
  );
}

export async function setCategoryActive(id: string, active: boolean) {
  must(
    await db
      .from("menu_categories")
      .update({ is_active: active })
      .eq("id", id)
      .select("id")
      .single(),
  );
}

export async function updateItem(input: {
  id: string;
  price: number;
  description: string;
  calories: number | null;
}) {
  must(
    await db
      .from("menu_items")
      .update({
        price: input.price,
        description: joinCalories(input.description, input.calories),
      })
      .eq("id", input.id)
      .select("id")
      .single(),
  );
}

export type OrderFilter = {
  days: number;
  search: string;
  state: "all" | "open" | "collected" | "rejected";
  type: "all" | "pickup" | "car" | "delivery";
};

function orderQuery(filter: OrderFilter) {
  let query = db
    .from("orders")
    .select(
      "order_no, customer_name, customer_phone, fulfilment, note, items, total, status, payment_status, paid_at",
      { count: "exact" },
    )
    .neq("payment_status", "pending");
  // Digits only, so what was typed cannot change the query. A search looks through every order.
  const digits = normalizePhone(filter.search).slice(0, 12);
  if (digits.length >= 7) query = query.like("customer_phone", `%${digits}%`);
  else if (digits) query = query.eq("order_no", Number(digits));
  else query = query.gte("paid_at", periodStart(filter.days).toISOString());

  if (filter.state === "open") query = query.in("status", ["new", "accepted", "ready"]);
  else if (filter.state !== "all") query = query.eq("status", filter.state);
  if (filter.type === "car") query = query.like("note", `${TO_CAR}%`);
  else if (filter.type !== "all") query = query.eq("fulfilment", filter.type);
  return query.order("paid_at", { ascending: false }).order("order_no", { ascending: false });
}

// The database returns at most 1,000 rows at a time.
const PAGE = 1000;
async function everyOrder(filter: OrderFilter) {
  const orders: Sale[] = [];
  for (;;) {
    const page = must(
      await orderQuery(filter).range(orders.length, orders.length + PAGE - 1),
    ) as Sale[];
    orders.push(...page);
    if (page.length < PAGE) return orders;
  }
}

const everything = { search: "", state: "all", type: "all" } as const;

export async function loadDashboard(days: number) {
  return { ...summarise(await everyOrder({ ...everything, days }), days), testMode: isTestMode() };
}

const SHOWN = 50;
export async function loadOrders(filter: OrderFilter, page: number) {
  const result = await orderQuery(filter).range(page * SHOWN, (page + 1) * SHOWN - 1);
  // Past the last page the database answers with an error instead of an empty list.
  if (result.status === 416) return { orders: [], total: result.count ?? 0, pages: 0 };
  const total = result.count ?? 0;
  return { orders: must(result) as Sale[], total, pages: Math.ceil(total / SHOWN) };
}

export const exportOrders = (filter: OrderFilter) => everyOrder(filter);

/** shortcut: adds up a year of orders on each visit; move it into the database when that becomes slow. */
export async function loadCustomers() {
  const all = customersOf(await everyOrder({ ...everything, days: 365 }));
  return { customers: all.slice(0, 500), total: all.length };
}

export async function updateDelivery(input: { enabled: boolean; fee: number }) {
  must(
    await db
      .from("store_settings")
      .update({ delivery_enabled: input.enabled, delivery_fee: input.fee })
      .eq("id", true)
      .select("id")
      .single(),
  );
}
