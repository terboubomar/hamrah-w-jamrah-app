import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Any staff member can see the menu and mark items sold out. Prices, sales and settings are for admins.

async function onlyAdmin(userId: string) {
  const { assertStaff } = await import("./orders.server");
  const server = await import("./admin.server");
  await assertStaff(userId);
  await server.assertAdmin(userId);
  return server;
}

export const fullMenuFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertStaff } = await import("./orders.server");
    const { loadFullMenu } = await import("./admin.server");
    await assertStaff(context.userId);
    return loadFullMenu();
  });

export const setItemAvailableFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid(), available: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { assertStaff } = await import("./orders.server");
    const { setItemAvailable } = await import("./admin.server");
    await assertStaff(context.userId);
    await setItemAvailable(data.id, data.available);
    return { ok: true };
  });

export const updateItemFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      id: z.uuid(),
      // 1 to 9,999 SAR, in halalas.
      price: z.number().int().min(100).max(999_900),
      description: z.string().trim().max(500),
      calories: z.number().int().min(1).max(20_000).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    await (await onlyAdmin(context.userId)).updateItem(data);
    return { ok: true };
  });

export const setCategoryActiveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid(), active: z.boolean() }))
  .handler(async ({ data, context }) => {
    await (await onlyAdmin(context.userId)).setCategoryActive(data.id, data.active);
    return { ok: true };
  });

const days = z.union([z.literal(1), z.literal(7), z.literal(30)]);

export const dashboardFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ days }))
  .handler(async ({ data, context }) => (await onlyAdmin(context.userId)).loadDashboard(data.days));

const orderFilter = z.object({
  days,
  search: z.string().max(30),
  state: z.enum(["all", "open", "collected", "rejected"]),
  type: z.enum(["all", "pickup", "car", "delivery"]),
});

// POST, so a searched phone number never ends up in a web address.
export const ordersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(orderFilter.extend({ page: z.number().int().min(0).max(10_000) }))
  .handler(async ({ data: { page, ...filter }, context }) =>
    (await onlyAdmin(context.userId)).loadOrders(filter, page),
  );

export const exportOrdersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(orderFilter)
  .handler(async ({ data, context }) => (await onlyAdmin(context.userId)).exportOrders(data));

export const customersFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await onlyAdmin(context.userId)).loadCustomers());

export const updateDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ enabled: z.boolean(), fee: z.number().int().min(0).max(20_000) }))
  .handler(async ({ data, context }) => {
    await (await onlyAdmin(context.userId)).updateDelivery(data);
    return { ok: true };
  });
