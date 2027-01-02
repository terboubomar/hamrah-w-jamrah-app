import { beforeEach, describe, expect, it, vi } from "vitest";

// A made-up database and payment company in memory. Nothing here reaches a real order or real money.
type Row = Record<string, unknown>;
const fake = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  roles: {} as Record<string, Record<string, unknown>>,
}));

vi.mock("./onesignal.server", () => ({
  isPushReady: () => false,
  isSmsReady: () => false,
  sendPush: vi.fn(),
  sendSms: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const tests: ((row: Row) => boolean)[] = [];
    let changes: Row | null = null;
    let added: Row | null = null;
    const run = () => {
      const rows = fake.tables[table];
      if (!rows) return { data: null, error: { code: "PGRST205", message: "no such table" } };
      if (added) rows.push(added);
      // Found and changed in one step, as Postgres does for one row.
      const found = rows.filter((row) => tests.every((test) => test(row)));
      if (changes) for (const row of found) Object.assign(row, changes);
      return { data: structuredClone(found), error: null };
    };
    const one = async () => {
      const { data, error } = run();
      return { data: data?.[0] ?? null, error };
    };
    const query: Record<string, unknown> = {
      update: (next: Row) => ((changes = next), query),
      insert: (row: Row) => ((added = row), query),
      eq: (key: string, value: unknown) => (tests.push((r) => r[key] === value), query),
      neq: (key: string, value: unknown) => (tests.push((r) => r[key] !== value), query),
      is: (key: string, value: unknown) => (tests.push((r) => (r[key] ?? null) === value), query),
      in: (key: string, list: unknown[]) => (tests.push((r) => list.includes(r[key])), query),
      // The only one in this file: what may be rejected.
      or: () => (
        tests.push(
          (r) =>
            ["new", "accepted"].includes(String(r["status"])) ||
            (r["status"] === "ready" && r["payment_id"] === "at_pickup"),
        ),
        query
      ),
      select: () => query,
      order: () => query,
      maybeSingle: one,
      single: one,
      then: (done: (value: unknown) => unknown, failed: () => unknown) =>
        Promise.resolve(run()).then(done, failed),
    };
    return query;
  };
  const getUserById = async (id: string) => ({
    data: { user: { app_metadata: fake.roles[id] ?? {} } },
    error: null,
  });
  return { supabaseAdmin: { from, auth: { admin: { getUserById } } } };
});

import { assertRole } from "./admin.server";
import { loadMenu, moveOrder, retryRefund, setBranch } from "./orders.server";

const bank = { refunded: false, posts: 0, down: false };
beforeEach(() => {
  fake.tables = {
    orders: [
      {
        id: "1",
        order_no: 1,
        status: "new",
        payment_status: "paid",
        payment_id: "pay_1",
        total: 1100,
      },
      { id: "2", order_no: 2, status: "ready", payment_status: "paid", payment_id: "at_pickup" },
      { id: "3", order_no: 3, status: "new", payment_status: "pending", payment_id: null },
    ],
    order_events: [],
    store_settings: [
      {
        id: true,
        is_open: true,
        delivery_enabled: true,
        delivery_fee: 1400,
        branch_load: "normal",
      },
    ],
    staff: [{ user_id: "admin" }, { user_id: "cashier" }, { user_id: "agent" }],
    menu_categories: [],
    menu_items: [],
  };
  fake.roles = {
    admin: { role: "admin", name: "المدير" },
    cashier: { role: "cashier", name: "سارة" },
    agent: { role: "agent" },
    left: { role: "admin" },
  };
  Object.assign(bank, { refunded: false, posts: 0, down: false });
  vi.stubEnv("MOYASAR_SECRET_KEY", "sk_test_abc");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    if (bank.down) throw new Error("no answer");
    if (init.method === "POST") {
      bank.posts++;
      if (bank.refunded) return new Response("{}", { status: 400 });
      bank.refunded = true;
    }
    return Response.json({
      status: bank.refunded ? "refunded" : "paid",
      amount: 1100,
      refunded: bank.refunded ? 1100 : 0,
    });
  });
});

const row = (id: string) => fake.tables["orders"]!.find((o) => o["id"] === id)!;
const events = () => fake.tables["order_events"]!.map((e) => [e["event"], e["actor"]]);
const results = async (jobs: Promise<unknown>[]) =>
  (await Promise.allSettled(jobs)).map((r) =>
    r.status === "fulfilled" ? "ok" : (r.reason as Error).message,
  );

describe("two devices on one order", () => {
  it("accepts it once, and remembers who", async () => {
    const accept = (by: string) => moveOrder({ id: "1", to: "accepted" }, by);
    expect(await results([accept("سارة"), accept("علي")])).toEqual(["ok", "order_changed"]);
    expect(events()).toEqual([["accepted", "سارة"]]);
  });
  it("collects the money once", async () => {
    const collect = () => moveOrder({ id: "2", to: "collected" }, "سارة");
    expect(await results([collect(), collect()])).toEqual(["ok", "order_changed"]);
    expect(events()).toHaveLength(1);
  });
  it("rejects it once, and returns the money once", async () => {
    const reject = () => moveOrder({ id: "1", to: "rejected", reason: "الفرع مزدحم" }, "سارة");
    expect(await results([reject(), reject()])).toEqual(["ok", "order_changed"]);
    expect(bank.posts).toBe(1);
    expect(row("1")).toMatchObject({ status: "rejected", payment_status: "refunded" });
  });
  it("never moves an order that is not paid", async () => {
    await expect(moveOrder({ id: "3", to: "accepted" }, "سارة")).rejects.toThrow("order_changed");
  });
});

describe("money that must go back", () => {
  it("keeps a failed refund in sight, then returns it once however often it is asked", async () => {
    bank.down = true;
    const first = await moveOrder({ id: "1", to: "rejected" }, "سارة");
    expect(first).toEqual({ refunded: false });
    expect(row("1")["payment_status"]).toBe("refund_failed");

    bank.down = false;
    await Promise.allSettled([retryRefund("1", "علي"), retryRefund("1", "سارة")]);
    expect(row("1")["payment_status"]).toBe("refunded");
    const asked = bank.posts;
    await expect(retryRefund("1", "علي")).rejects.toThrow();
    expect(bank.posts).toBe(asked);
    expect(events().slice(0, 2)).toEqual([
      ["rejected", "سارة"],
      ["refund_failed", "سارة"],
    ]);
  });
  it("sees that the payment company already returned it", async () => {
    Object.assign(row("1"), { status: "rejected", payment_status: "refund_failed" });
    bank.refunded = true;
    expect(await retryRefund("1", "علي")).toEqual({ refunded: true });
    expect(bank.posts).toBe(0);
  });
  it("asks for nothing back when nothing was paid", async () => {
    await moveOrder({ id: "2", to: "rejected", reason: "لم يحضر العميل" }, "سارة");
    expect(bank.posts).toBe(0);
    expect(events()).toEqual([["rejected", "سارة"]]);
  });
});

it("works the same before the history table exists", async () => {
  delete fake.tables["order_events"];
  await moveOrder({ id: "1", to: "accepted" }, "سارة");
  expect(row("1")["status"]).toBe("accepted");
});

describe("the branch", () => {
  const settings = () => fake.tables["store_settings"]![0]!;
  const pause = { mode: "paused" as const, minutes: 30, reason: "صيانة", seen: null };
  it("lets the first of two decisions win", async () => {
    const open = { mode: "busy" as const, seen: null };
    expect(await results([setBranch(pause, "سارة"), setBranch(open, "علي")])).toEqual([
      "ok",
      "branch_changed",
    ]);
    await setBranch({ ...open, seen: String(settings()["branch_at"]) }, "علي");
    expect(settings()).toMatchObject({ is_open: true, branch_load: "busy", paused_until: null });
  });
  it("closes the app for customers, and keeps the reason and the name inside", async () => {
    await setBranch(pause, "سارة");
    const { settings: shown } = await loadMenu();
    expect(shown).toEqual({
      is_open: false,
      delivery_enabled: true,
      delivery_fee: 1400,
      reopens_at: settings()["paused_until"],
      busy_minutes: null,
    });
  });
});

describe("roles on the server", () => {
  it("names the employee, and refuses everyone else", async () => {
    expect(await assertRole("cashier", "admin", "cashier")).toBe("سارة");
    await expect(assertRole("agent", "admin", "cashier")).rejects.toThrow("not_allowed");
    await expect(assertRole("cashier", "admin")).rejects.toThrow("not_allowed");
    // Removed from the staff while still signed in.
    await expect(assertRole("left", "admin")).rejects.toThrow("not_allowed");
  });
});
