import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ROLES } from "./admin";

// Cashier actions. Each one checks the role of the signed-in user on the server.

export const checkStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { staffRole } = await import("./admin.server");
    return { role: await staffRole(context.userId) };
  });

export const moveOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.discriminatedUnion("to", [
      z.object({
        to: z.literal("accepted"),
        id: z.uuid(),
        readyMinutes: z.number().int().min(1).max(180),
      }),
      z.object({ to: z.enum(["ready", "collected"]), id: z.uuid() }),
      z.object({
        to: z.literal("rejected"),
        id: z.uuid(),
        reason: z.string().trim().min(1).max(200),
      }),
    ]),
  )
  .handler(async ({ data, context }) => {
    const { moveOrder } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "cashier");
    return moveOrder(data);
  });

export const retryRefundFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { retryRefund } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "cashier");
    return retryRefund(data.id);
  });

export const confirmRecentPaymentsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { confirmRecentPayments } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, ...ROLES);
    return confirmRecentPayments();
  });

export const setStoreOpenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ isOpen: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { setStoreOpen } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "cashier");
    await setStoreOpen(data.isOpen);
    return { ok: true };
  });
