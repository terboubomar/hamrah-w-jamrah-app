import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Cashier actions. Each one checks on the server that the signed-in user is branch staff.

export const checkStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertStaff } = await import("./orders.server");
    const { isAdmin } = await import("./admin.server");
    try {
      await assertStaff(context.userId);
      return { staff: true, admin: await isAdmin(context.userId) };
    } catch (error) {
      if (error instanceof Error && error.message === "not_staff")
        return { staff: false, admin: false };
      throw error;
    }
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
    const { assertStaff, moveOrder } = await import("./orders.server");
    await assertStaff(context.userId);
    return moveOrder(data);
  });

export const retryRefundFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { assertStaff, retryRefund } = await import("./orders.server");
    await assertStaff(context.userId);
    return retryRefund(data.id);
  });

export const confirmRecentPaymentsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertStaff, confirmRecentPayments } = await import("./orders.server");
    await assertStaff(context.userId);
    return confirmRecentPayments();
  });

export const setStoreOpenFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ isOpen: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { assertStaff, setStoreOpen } = await import("./orders.server");
    await assertStaff(context.userId);
    await setStoreOpen(data.isOpen);
    return { ok: true };
  });
