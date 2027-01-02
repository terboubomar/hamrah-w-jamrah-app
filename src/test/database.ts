import { readFileSync } from "node:fs";

import { PGlite } from "@electric-sql/pglite";

/** A real in-memory Postgres with the restaurant's tables and nobody's data. */
export async function openDatabase() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create publication supabase_realtime;`);
  for (const file of ["schema", "operations", "reports"])
    await db.exec(readFileSync(`database/${file}.sql`, "utf8"));
  return db;
}

/** The part of the Supabase client the reports use, with the rights the server has. */
export function serverClient(db: PGlite) {
  return {
    async rpc(name: string, args: Record<string, unknown> = {}) {
      const keys = Object.keys(args);
      try {
        const data = await db.transaction(async (tx) => {
          await tx.exec("set local role service_role");
          const list = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
          const { rows } = await tx.query<{ v: unknown }>(
            `select public.${name}(${list}) as v`,
            keys.map((k) => args[k]),
          );
          return rows[0]?.v;
        });
        return { data, error: null };
      } catch (error) {
        const { code, message } = error as { code: string; message: string };
        return { data: null, error: { code, message } };
      }
    },
    from: () => ({
      select: () => ({
        single: async () => ({
          data: (await db.query("select * from public.store_settings")).rows[0],
          error: null,
        }),
      }),
    }),
  };
}

export type Row = {
  /** Wall time in Riyadh: "2026-12-10 05:59:59". */
  created?: string;
  paid?: string | null;
  accepted?: string;
  ready?: string;
  closed?: string;
  phone?: string;
  name?: string;
  kind?: "pickup" | "car" | "delivery";
  items?: {
    item_id?: string;
    name: string;
    quantity: number;
    total: number;
    choices?: string[];
  }[];
  subtotal?: number;
  fee?: number;
  status?: "new" | "accepted" | "ready" | "collected" | "rejected";
  payment?: "pending" | "paid" | "refunded" | "refund_failed";
  payment_id?: string | null;
  reason?: string;
  test?: boolean;
};

let made = 0;
export async function addOrder(db: PGlite, o: Row) {
  const time = (t: string | null | undefined) => (t ? `${t}+03` : null);
  const subtotal = o.subtotal ?? o.items?.reduce((n, i) => n + i.total, 0) ?? 1000;
  const fee = o.fee ?? 0;
  made++;
  const { rows } = await db.query<{ id: string; order_no: number }>(
    `insert into public.orders (request_id, customer_name, customer_phone, fulfilment, delivery_address, note, items,
       subtotal, delivery_fee, total, status, payment_status, payment_id, reject_reason, test,
       created_at, paid_at, accepted_at, ready_at, closed_at)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
     returning id, order_no::int as order_no`,
    [
      o.name ?? "عميل",
      o.phone ?? `05${String(made).padStart(8, "0")}`,
      o.kind === "delivery" ? "delivery" : "pickup",
      o.kind === "delivery" ? "القطيف، شارع 1" : null,
      o.kind === "car" ? "استلام من السيارة: كامري" : null,
      JSON.stringify(o.items ?? [{ item_id: "a", name: "صحن", quantity: 1, total: subtotal }]),
      subtotal,
      fee,
      subtotal + fee,
      o.status ?? "collected",
      o.payment ?? "paid",
      o.payment_id === undefined ? `pay_${made}` : o.payment_id,
      o.reason ?? null,
      o.test ?? null,
      time(o.created ?? o.paid ?? o.closed),
      time(o.paid),
      time(o.accepted),
      time(o.ready),
      time(o.closed),
    ],
  );
  return rows[0]!;
}
