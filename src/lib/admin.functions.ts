import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Any staff member can see the menu and mark items sold out. Prices, sales and settings are for admins.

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
    const { assertStaff } = await import("./orders.server");
    const { assertAdmin, updateItem } = await import("./admin.server");
    await assertStaff(context.userId);
    await assertAdmin(context.userId);
    await updateItem(data);
    return { ok: true };
  });

export const salesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ days: z.union([z.literal(1), z.literal(7), z.literal(30)]) }))
  .handler(async ({ data, context }) => {
    const { assertStaff } = await import("./orders.server");
    const { assertAdmin, loadSales } = await import("./admin.server");
    await assertStaff(context.userId);
    await assertAdmin(context.userId);
    return loadSales(data.days);
  });

export const updateDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ enabled: z.boolean(), fee: z.number().int().min(0).max(20_000) }))
  .handler(async ({ data, context }) => {
    const { assertStaff } = await import("./orders.server");
    const { assertAdmin, updateDelivery } = await import("./admin.server");
    await assertStaff(context.userId);
    await assertAdmin(context.userId);
    await updateDelivery(data);
    return { ok: true };
  });
