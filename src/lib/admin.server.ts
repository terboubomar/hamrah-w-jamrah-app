import { periodStart, sellable, summarise, type Sale } from "./admin";
import { isTestMode } from "./moyasar.server";
import { joinCalories, splitCalories, type MenuItem } from "./orders";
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
    db.from("menu_categories").select("id, name").eq("is_active", true).order("sort"),
    db
      .from("menu_items")
      .select("id, category_id, name, description, price, image_url, options, is_active")
      .order("sort"),
  ]);
  const all = must(items) as (MenuItem & { is_active: boolean })[];
  const shown = new Set(sellable(all).map((i) => i.id));
  return {
    categories: must(categories) as { id: string; name: string }[],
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

const PAGE = 1000;
export async function loadSales(days: number) {
  const from = periodStart(days).toISOString();
  const orders: Sale[] = [];
  // The database returns at most 1,000 rows at a time.
  for (let page: Sale[] = []; orders.length === 0 || page.length === PAGE;) {
    page = must(
      await db
        .from("orders")
        .select(
          "order_no, customer_name, customer_phone, fulfilment, items, total, status, payment_status, paid_at",
        )
        .neq("payment_status", "pending")
        .gte("paid_at", from)
        .order("paid_at", { ascending: false })
        .order("order_no", { ascending: false })
        .range(orders.length, orders.length + PAGE - 1),
    ) as Sale[];
    orders.push(...page);
    if (page.length === 0) break;
  }
  return { ...summarise(orders), latest: orders.slice(0, 200), testMode: isTestMode() };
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
