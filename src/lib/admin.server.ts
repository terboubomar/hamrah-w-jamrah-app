import {
  customersOf,
  periodStart,
  readRole,
  roleNames,
  sellable,
  compare,
  type Role,
  type Sale,
} from "./admin";
import { isTestMode } from "./moyasar.server";
import type { Operations } from "./operations";
import { joinCalories, normalizePhone, splitCalories, TO_CAR, type MenuItem } from "./orders";
import { db, must } from "./orders.server";

/**
 * `app_metadata` can only be written with the service role, so a user cannot pick their own role.
 * Removing someone from the staff table ends their access at once, even while they are signed in.
 */
async function staffMember(userId: string): Promise<{ role: Role | null; name: unknown } | null> {
  const row = await db.from("staff").select("user_id").eq("user_id", userId).maybeSingle();
  if (row.error) throw new Error(row.error.message);
  if (!row.data) return null;
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) throw new Error(error.message);
  return { role: readRole(data.user.app_metadata["role"]), name: data.user.app_metadata["name"] };
}

export const staffRole = async (userId: string) => (await staffMember(userId))?.role ?? null;

/** Returns the employee's name for the order's history. An account without one is named by its role. */
export async function assertRole(userId: string, ...allowed: Role[]) {
  const member = await staffMember(userId);
  if (!member?.role || !allowed.includes(member.role)) throw new Error("not_allowed");
  return typeof member.name === "string" && member.name ? member.name : roleNames[member.role];
}

export async function listEmployees() {
  const rows = must(await db.from("staff").select("user_id").order("created_at")) as {
    user_id: string;
  }[];
  return Promise.all(
    rows.map(async ({ user_id }) => {
      const { data, error } = await db.auth.admin.getUserById(user_id);
      if (error) throw new Error(error.message);
      const { app_metadata: meta, email = "", last_sign_in_at } = data.user;
      return {
        id: user_id,
        name: typeof meta["name"] === "string" ? meta["name"] : "",
        email,
        role: readRole(meta["role"]),
        lastSignIn: last_sign_in_at ?? null,
      };
    }),
  );
}

type Saved = { ok: true } | { ok: false; reason: "email_used" | "weak_password" };
function refused(error: { code?: string | undefined; message: string }): Saved {
  if (error.code === "email_exists" || error.code === "user_already_exists")
    return { ok: false, reason: "email_used" };
  if (error.code === "weak_password") return { ok: false, reason: "weak_password" };
  throw new Error(error.message);
}

export async function addEmployee(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
}): Promise<Saved> {
  const { data, error } = await db.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    app_metadata: { role: input.role, name: input.name },
  });
  if (error) return refused(error);
  const added = await db.from("staff").insert({ user_id: data.user.id });
  if (added.error) {
    // Without this the email would stay taken by an account with no access.
    await db.auth.admin.deleteUser(data.user.id);
    throw new Error(added.error.message);
  }
  return { ok: true };
}

/** Only staff accounts can be changed here, and nobody can lock themselves out of the panel. */
async function assertChangeable(id: string, by: string, locksOut: boolean) {
  if (id === by && locksOut) throw new Error("own_account");
  const row = await db.from("staff").select("user_id").eq("user_id", id).maybeSingle();
  must(row);
}

export async function updateEmployee(
  input: { id: string; name: string; role: Role; password?: string | undefined },
  by: string,
): Promise<Saved> {
  await assertChangeable(input.id, by, input.role !== "admin");
  const { error } = await db.auth.admin.updateUserById(input.id, {
    app_metadata: { role: input.role, name: input.name },
    ...(input.password ? { password: input.password } : {}),
  });
  return error ? refused(error) : { ok: true };
}

export async function removeEmployee(id: string, by: string) {
  await assertChangeable(id, by, true);
  // The staff row goes with the account.
  const { error } = await db.auth.admin.deleteUser(id);
  if (error) throw new Error(error.message);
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
      "id, order_no, customer_name, customer_phone, fulfilment, note, items, total, status, payment_status, payment_id, paid_at, closed_at",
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

/** Until database/reports.sql is applied. After that the panel shows src/components/overview.tsx instead. */
export async function loadDashboard(days: number) {
  // One day more: an order that came in before 6:00 can be collected and paid after it.
  const orders = await everyOrder({ ...everything, days: days * 2 + 1 });
  return { ...compare(orders, days), testMode: isTestMode() };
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

/** Needs database/operations.sql. */
export async function updateOperations(operations: Operations) {
  must(await db.from("store_settings").update({ operations }).eq("id", true).select("id").single());
}
