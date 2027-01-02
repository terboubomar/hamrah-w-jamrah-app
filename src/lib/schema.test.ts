import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

// Runs database/schema.sql on a real in-memory Postgres and checks who can read and write.
const db = new PGlite();
const staff = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";

async function as<T>(role: string, userId: string | null, sql: string) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${role}; set local test.uid = '${userId ?? ""}';`);
    return (await tx.query<T>(sql)).rows;
  });
}

const insert = (extra = "") => `insert into public.orders
  (request_id, customer_name, customer_phone, fulfilment, items, subtotal, total${extra && ", status"})
  values (gen_random_uuid(), 'اختبار', '0500000000', 'pickup', '[]', 1500, 1500${extra}) returning id, order_no`;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create publication supabase_realtime;`);
  await db.exec(readFileSync("database/schema.sql", "utf8"));
  await db.exec(readFileSync("database/operations.sql", "utf8"));
  await db.exec(`insert into auth.users values ('${staff}'), ('${other}');
    insert into public.staff (user_id) values ('${staff}');`);
}, 30_000);

describe("database/schema.sql", () => {
  it("keeps a held order out of the branch's way", async () => {
    await as(
      "service_role",
      null,
      insert()
        .replace("total)", "total, payment_id)")
        .replace("1500, 1500)", "1500, 1500, 'held_link')"),
    );
    const held = "payment_status = 'pending' and payment_id = 'held_link'";
    expect(
      await as("authenticated", staff, `select id from public.orders where ${held}`),
    ).toHaveLength(1);
    expect(
      await as("service_role", null, `delete from public.orders where ${held} returning id`),
    ).toHaveLength(1);
  });
  it("lets the server create an order", async () => {
    const [row] = await as<{ order_no: number }>("service_role", null, insert());
    expect(Number(row?.order_no)).toBe(1002);
  });
  it("shows orders to staff only", async () => {
    const q = "select id from public.orders";
    expect(await as("authenticated", staff, q)).toHaveLength(1);
    expect(await as("authenticated", other, q)).toHaveLength(0);
    await expect(as("anon", null, q)).rejects.toThrow(/permission denied/);
  });
  it("blocks every direct write from a browser", async () => {
    await expect(as("anon", null, insert())).rejects.toThrow(/permission denied/);
    for (const sql of [
      insert(),
      "update public.orders set payment_status = 'paid'",
      "update public.store_settings set is_open = true",
      `insert into public.staff (user_id) values ('${other}')`,
    ])
      await expect(as("authenticated", staff, sql)).rejects.toThrow(/permission denied/);
  });
  it("keeps sign-in codes on the server", async () => {
    const q = "select * from public.phone_codes";
    expect(await as("service_role", null, q)).toHaveLength(0);
    await expect(as("anon", null, q)).rejects.toThrow(/permission denied/);
    await expect(as("authenticated", staff, q)).rejects.toThrow(/permission denied/);
  });
  it("keeps the order history readable by staff and written by the server only", async () => {
    const q = "select actor from public.order_events";
    const add = `insert into public.order_events (order_id, event, actor)
      select id, 'accepted', 'سارة' from public.orders limit 1`;
    await as("service_role", null, add);
    expect(await as("authenticated", staff, q)).toEqual([{ actor: "سارة" }]);
    expect(await as("authenticated", other, q)).toHaveLength(0);
    await expect(as("authenticated", staff, add)).rejects.toThrow(/permission denied/);
    for (const change of [
      "update public.order_events set actor = 'x'",
      "delete from public.order_events",
    ])
      await expect(as("service_role", null, change)).rejects.toThrow(/permission denied/);
  });
  it("lets only the first of two devices change the branch", async () => {
    const pause = "update public.store_settings set is_open = false, branch_at = now()";
    const first = `${pause} where branch_at is null returning to_json(branch_at) #>> '{}' as seen`;
    const [saved] = await as<{ seen: string }>("service_role", null, first);
    expect(await as("service_role", null, first)).toHaveLength(0);
    // The next decision sends back the time it saw, as the API wrote it.
    const next = `${pause} where branch_at = '${saved!.seen}' returning id`;
    expect(await as("service_role", null, next)).toHaveLength(1);
  });
  it("moves, collects and rejects an order once, however many devices try", async () => {
    const [row] = await as<{ id: string }>(
      "service_role",
      null,
      insert()
        .replace("total)", "total, payment_status, payment_id)")
        .replace("1500, 1500)", "1500, 1500, 'paid', 'at_pickup')"),
    );
    // The same condition as moveOrder in orders.server.ts.
    const move = (to: string, from: string) =>
      as(
        "service_role",
        null,
        `update public.orders set status = '${to}' where id = '${row!.id}'
          and payment_status = 'paid' and status = '${from}' returning id`,
      );
    for (const [to, from] of [
      ["accepted", "new"],
      ["ready", "accepted"],
      ["collected", "ready"],
    ] as const) {
      expect(await move(to, from)).toHaveLength(1);
      expect(await move(to, from)).toHaveLength(0);
    }
    expect(await move("rejected", "ready")).toHaveLength(0);
  });
  it("never moves an unpaid order forward", async () => {
    await expect(as("service_role", null, insert(", 'accepted'"))).rejects.toThrow(/check/);
  });
});
