import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { ROLES, type Role } from "./admin";
import { operationsInput } from "./operations";

// Every function names the roles that may call it. Hiding a page in the panel is not a protection.

async function allow(userId: string, ...roles: Role[]) {
  const server = await import("./admin.server");
  await server.assertRole(userId, ...roles);
  return server;
}

export const fullMenuFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await allow(context.userId, ...ROLES)).loadFullMenu());

export const setItemAvailableFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid(), available: z.boolean() }))
  .handler(async ({ data, context }) => {
    const server = await allow(context.userId, "admin", "cashier");
    await server.setItemAvailable(data.id, data.available);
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
    await (await allow(context.userId, "admin")).updateItem(data);
    return { ok: true };
  });

export const setCategoryActiveFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid(), active: z.boolean() }))
  .handler(async ({ data, context }) => {
    await (await allow(context.userId, "admin")).setCategoryActive(data.id, data.active);
    return { ok: true };
  });

const days = z.union([z.literal(1), z.literal(7), z.literal(30)]);

export const dashboardFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ days }))
  .handler(async ({ data, context }) =>
    (await allow(context.userId, "admin")).loadDashboard(data.days),
  );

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
    (await allow(context.userId, "admin", "agent")).loadOrders(filter, page),
  );

export const exportOrdersFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(orderFilter)
  .handler(async ({ data, context }) => (await allow(context.userId, "admin")).exportOrders(data));

export const customersFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await allow(context.userId, "admin")).loadCustomers());

export const updateDeliveryFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ enabled: z.boolean(), fee: z.number().int().min(0).max(20_000) }))
  .handler(async ({ data, context }) => {
    await (await allow(context.userId, "admin")).updateDelivery(data);
    return { ok: true };
  });

export const updateOperationsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(operationsInput)
  .handler(async ({ data, context }) => {
    await (await allow(context.userId, "admin")).updateOperations(data);
    return { ok: true };
  });

const name = z.string().trim().min(2).max(60);
const password = z.string().min(8).max(72);
const role = z.enum(ROLES);

export const employeesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({
    me: context.userId,
    employees: await (await allow(context.userId, "admin")).listEmployees(),
  }));

export const addEmployeeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({ name, email: z.string().trim().toLowerCase().pipe(z.email()), password, role }),
  )
  .handler(async ({ data, context }) => (await allow(context.userId, "admin")).addEmployee(data));

export const updateEmployeeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid(), name, role, password: password.optional() }))
  .handler(async ({ data, context }) =>
    (await allow(context.userId, "admin")).updateEmployee(data, context.userId),
  );

export const removeEmployeeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data, context }) => {
    await (await allow(context.userId, "admin")).removeEmployee(data.id, context.userId);
    return { ok: true };
  });
