import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ROLES } from "./admin";
import { branchInput } from "./operations";
import { callOrderInput, OrderError, publicOrigin } from "./orders";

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
      z.object({ to: z.enum(["accepted", "ready", "collected"]), id: z.uuid() }),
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
    return moveOrder(data, await assertRole(context.userId, "admin", "cashier"));
  });

export const retryRefundFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { retryRefund } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    return retryRefund(data.id, await assertRole(context.userId, "admin", "cashier"));
  });

export const confirmRecentPaymentsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { confirmRecentPayments } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, ...ROLES);
    // The timers use the server's clock, because a tablet's own clock can be wrong.
    return { ...(await confirmRecentPayments()), now: Date.now() };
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

/** Busy, paused or normal. Needs database/operations.sql. */
export const setBranchFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(branchInput)
  .handler(async ({ data, context }) => {
    const { setBranch } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await setBranch(data, await assertRole(context.userId, "admin", "cashier"));
    return { ok: true };
  });

// Orders taken on the phone.

export const callMenuFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { loadMenu } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "agent");
    return loadMenu();
  });

export const createOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(callOrderInput)
  .handler(async ({ data: { pay, ...order }, context }) => {
    const { placeOrder, textLink } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "agent");
    const { getRequest } = await import("@tanstack/react-start/server");
    try {
      const { orderNo, paymentUrl } = await placeOrder(order, publicOrigin(getRequest().url), pay);
      return {
        ok: true as const,
        orderNo,
        paymentUrl,
        sms: paymentUrl ? await textLink(orderNo) : ("off" as const),
      };
    } catch (error) {
      if (error instanceof OrderError) return { ok: false as const, reason: error.code };
      throw error;
    }
  });

export const textLinkFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ orderNo: z.number().int() }))
  .handler(async ({ data, context }) => {
    const { textLink } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "agent");
    return textLink(data.orderNo);
  });

export const holdOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(callOrderInput)
  .handler(async ({ data: { pay, ...order }, context }) => {
    const { holdOrder } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "agent");
    try {
      await holdOrder(order, pay);
      return { ok: true as const };
    } catch (error) {
      if (error instanceof OrderError) return { ok: false as const, reason: error.code };
      throw error;
    }
  });

export const takeHeldOrderFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { takeHeldOrder } = await import("./orders.server");
    const { assertRole } = await import("./admin.server");
    await assertRole(context.userId, "admin", "agent");
    return takeHeldOrder(data.id);
  });
