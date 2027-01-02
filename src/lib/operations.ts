import { z } from "zod";

import { isToCar, type Sale } from "./admin";
import { AT_PICKUP, isOwed, type OrderStatus } from "./orders";

// How the branch runs: time limits, the order queue and whether orders are taken. Pure code only, like orders.ts.

const MINUTE = 60_000;
const DAY = 24 * 60;

/** Target, warning and critical, in seconds. */
const limits = z
  .tuple([z.number().int().min(5), z.number().int(), z.number().int().max(7200)])
  .refine(([target, warning, critical]) => target < warning && warning < critical);
const minutes = z.number().int().min(0).max(120);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const operationsInput = z
  .object({
    accept: limits,
    prepare: limits,
    collect: limits,
    handover: limits,
    /** Minutes added to the preparation time. */
    busy: minutes,
    veryBusy: minutes,
    /** The pause offered first, in minutes. */
    pause: z.number().int().min(5).max(720),
    /** Null: the branch opens and closes by hand only. */
    hours: z
      .object({ opens: clock, closes: clock })
      .refine((h) => h.opens !== h.closes)
      .nullable(),
  })
  .refine((o) => o.busy <= o.veryBusy);
export type Operations = z.infer<typeof operationsInput>;
export type Stage = "accept" | "prepare" | "collect" | "handover";

export const DEFAULTS: Operations = {
  accept: [30, 45, 60],
  prepare: [600, 720, 900],
  collect: [300, 600, 900],
  handover: [300, 480, 720],
  busy: 10,
  veryBusy: 20,
  pause: 30,
  hours: null,
};

/** A damaged or missing setting never stops the panel or the orders. */
export function readOperations(saved: unknown): Operations {
  const read = operationsInput.safeParse({ ...DEFAULTS, ...(saved as object | null) });
  return read.success ? read.data : DEFAULTS;
}

// The branch.

export const LOADS = ["normal", "busy", "very_busy"] as const;
export type Load = (typeof LOADS)[number];
export const loadNames: Record<Load, string> = {
  normal: "طبيعي",
  busy: "مزدحم",
  very_busy: "مزدحم جدًا",
};
export const PAUSE_REASONS = ["ضغط الطلبات", "نفاد المنتجات", "مشكلة تقنية", "صيانة"];

/** The one row of store_settings. The optional columns come with database/operations.sql. */
export type BranchRow = {
  is_open: boolean;
  branch_load?: Load;
  paused_until?: string | null;
  pause_reason?: string | null;
  branch_by?: string | null;
  branch_at?: string | null;
  operations?: unknown;
};

export const branchInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.enum(LOADS), seen: z.string().max(40).nullable() }),
  z.object({
    mode: z.literal("paused"),
    /** Null: until someone opens it. */
    minutes: z.number().int().min(5).max(720).nullable(),
    reason: z.string().trim().min(2).max(100),
    /** The `branch_at` on the employee's screen. */
    seen: z.string().max(40).nullable(),
  }),
]);
export type BranchInput = z.infer<typeof branchInput>;

/**
 * A timed pause is only a time to compare with, so nothing has to run when it ends,
 * and it can never undo a later decision: each decision writes the whole state.
 */
export function branchColumns(input: BranchInput, by: string, now = Date.now()) {
  const who = { branch_by: by, branch_at: new Date(now).toISOString() };
  if (input.mode !== "paused")
    return {
      ...who,
      is_open: true,
      branch_load: input.mode,
      paused_until: null,
      pause_reason: null,
    };
  return {
    ...who,
    is_open: input.minutes !== null,
    paused_until:
      input.minutes === null ? null : new Date(now + input.minutes * MINUTE).toISOString(),
    pause_reason: input.reason,
  };
}

const ofDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** Riyadh is three hours ahead of UTC all year. */
const minuteOfDay = (now: number) => (Math.floor(now / MINUTE) + 3 * 60) % DAY;

/** Minutes until the branch opens. 0 while it is open, also past midnight. */
function untilOpen(hours: Operations["hours"], now: number) {
  if (!hours) return 0;
  const [at, opens, closes] = [minuteOfDay(now), ofDay(hours.opens), ofDay(hours.closes)];
  const since = (at - opens + DAY) % DAY;
  return since < (closes - opens + DAY) % DAY ? 0 : DAY - since;
}

/** Whether orders are taken now. The server asks this before every order, and the panel shows the same answer. */
export function branchNow(row: BranchRow, now = Date.now()) {
  const ops = readOperations(row.operations);
  const load = LOADS.find((l) => l === row.branch_load) ?? "normal";
  const until = Date.parse(row.paused_until ?? "");
  const paused = !row.is_open || until > now;
  // When a pause ends after closing time, orders wait for the next opening.
  const from = Math.max(now, until || 0);
  const wait = untilOpen(ops.hours, from);
  const reopens = wait ? (Math.floor(from / MINUTE) + wait) * MINUTE : from;
  const extra = { normal: 0, busy: ops.busy, very_busy: ops.veryBusy }[load];
  return {
    load,
    accepting: !paused && wait === 0,
    cause: paused ? ("paused" as const) : wait ? ("hours" as const) : null,
    reopensAt: !row.is_open || reopens <= now ? null : new Date(reopens).toISOString(),
    prepareMinutes: Math.round(ops.prepare[0] / 60) + extra,
    /** The limits for orders now: a busy branch has more time to prepare. */
    ops: { ...ops, prepare: ops.prepare.map((s) => s + extra * 60) as Operations["prepare"] },
  };
}

// Time.

/** 35 ث, then 08:42, then 1 س 15 د. */
export function formatSpan(seconds: number) {
  const two = (n: number) => String(n).padStart(2, "0");
  if (seconds < 60) return `${seconds} ث`;
  if (seconds < 3600) return `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
  return `${Math.floor(seconds / 3600)} س ${Math.floor((seconds % 3600) / 60)} د`;
}

export const HEALTH = ["normal", "near", "late", "critical"] as const;
export type Health = (typeof HEALTH)[number];
export const healthNames: Record<Health, string> = {
  normal: "",
  near: "اقترب من الحد",
  late: "متأخر",
  critical: "متأخر جدًا",
};
export const stageNames: Record<Stage, string> = {
  accept: "بانتظار القبول",
  prepare: "في التحضير",
  collect: "بانتظار العميل",
  handover: "بانتظار المندوب",
};

type Timed = Pick<Sale, "fulfilment" | "status"> & {
  paid_at: string | null;
  accepted_at?: string | null;
  ready_at?: string | null;
  closed_at?: string | null;
};
const time = (at: string | null | undefined) => {
  const ms = Date.parse(at ?? "");
  return Number.isNaN(ms) ? null : ms;
};
/** Whole seconds, never negative. Null when a time is missing or unreadable. */
const between = (from: number | null, to: number | null) =>
  from === null || to === null ? null : Math.max(0, Math.floor((to - from) / 1000));

/**
 * How long the order has been in its stage, and in the branch. `paid_at` is when it reached the branch:
 * the payment for an online order, the call for one paid at pickup. So waiting for a payment never counts.
 */
export function timing(order: Timed, now: number, ops: Operations) {
  const over = order.status === "collected" || order.status === "rejected";
  const arrived = time(order.paid_at);
  const total = between(arrived, over ? time(order.closed_at) : now);
  if (over) return { stage: null, seconds: null, since: null, total, health: "normal" as Health };
  const [stage, since] = (
    {
      new: ["accept", arrived],
      accepted: ["prepare", time(order.accepted_at)],
      ready: [order.fulfilment === "delivery" ? "handover" : "collect", time(order.ready_at)],
    } satisfies Partial<Record<OrderStatus, [Stage, number | null]>>
  )[order.status as "new"] as [Stage, number | null];
  const seconds = between(since, now);
  const passed = seconds === null ? 0 : ops[stage].filter((limit) => seconds >= limit).length;
  return { stage, seconds, since, total, health: HEALTH[passed]! };
}
export const isLate = (health: Health) => health === "late" || health === "critical";

// The queue.

export type QueueOrder = Sale & { accepted_at?: string | null; ready_at?: string | null };
export const noFilter = {
  only: "all" as "all" | "new" | "accepted" | "ready" | "late" | "review",
  type: "all" as "all" | "pickup" | "car" | "delivery",
  pay: "all" as "all" | "owed" | "paid",
  /** Minutes in the branch. */
  age: "0" as "0" | "10" | "20" | "30",
  sort: "stage" as "stage" | "oldest" | "newest" | "waiting" | "urgent",
  search: "",
};
export type QueueFilter = typeof noFilter;

/** Rejected, but the customer's money is not back yet. */
export const needsReview = (o: Pick<Sale, "status" | "payment_status">) =>
  o.status === "rejected" && o.payment_status !== "refunded";

const typeOf = (o: Pick<Sale, "fulfilment" | "note">) =>
  o.fulfilment === "delivery" ? "delivery" : isToCar(o) ? "car" : "pickup";

/** Whether an order is in one filter. These are questions about an order, not states saved with it. */
export function inFilter<K extends Exclude<keyof QueueFilter, "sort">>(
  order: QueueOrder,
  key: K,
  value: QueueFilter[K],
  now: number,
  ops: Operations,
): boolean {
  const review = needsReview(order);
  switch (key) {
    case "only":
      if (value === "review") return review;
      if (review) return false;
      if (value === "late") return isLate(timing(order, now, ops).health);
      return value === "all" || order.status === value;
    case "type":
      return value === "all" || typeOf(order) === value;
    case "pay":
      return value === "all" || isOwed(order) === (value === "owed");
    case "age":
      return (timing(order, now, ops).total ?? 0) >= Number(value) * 60;
    default: {
      const text = (value as string).trim();
      const digits = text.replace(/[\s+-]/g, "").replace(/^(?:00)?966/, "0");
      return (
        !text ||
        order.customer_name.includes(text) ||
        (/^\d+$/.test(digits) &&
          (String(order.order_no).includes(digits) || order.customer_phone.includes(digits)))
      );
    }
  }
}

const STAGES: OrderStatus[] = ["new", "accepted", "ready"];

export function queueOf(
  orders: QueueOrder[],
  filter: QueueFilter,
  now: number,
  ops: Operations,
): QueueOrder[] {
  const keys = ["only", "type", "pay", "age", "search"] as const;
  const arrived = (o: QueueOrder) => time(o.paid_at) ?? 0;
  const since = (o: QueueOrder) => timing(o, now, ops).since ?? arrived(o);
  const urgency = (o: QueueOrder) => -HEALTH.indexOf(timing(o, now, ops).health);
  const by: Record<QueueFilter["sort"], (o: QueueOrder) => number[]> = {
    stage: (o) => [STAGES.indexOf(o.status), arrived(o)],
    oldest: (o) => [arrived(o)],
    newest: (o) => [-arrived(o)],
    waiting: (o) => [since(o)],
    urgent: (o) => [urgency(o), STAGES.indexOf(o.status), since(o)],
  };
  return (
    orders
      .filter((o) => keys.every((key) => inFilter(o, key, filter[key], now, ops)))
      // The number decides between equal times, so two rows never trade places.
      .map((o) => ({ o, rank: [...by[filter.sort](o), o.order_no] }))
      .sort((a, b) => {
        const i = a.rank.findIndex((value, at) => value !== b.rank[at]);
        return i < 0 ? 0 : a.rank[i]! - b.rank[i]!;
      })
      .map(({ o }) => o)
  );
}

/** Keeps the rows where they are while someone is touching them. What is new goes to the end until then. */
export const keepPlaces = (ids: string[], before: string[]) => [
  ...before.filter((id) => ids.includes(id)),
  ...ids.filter((id) => !before.includes(id)),
];

// Words.

type Paid = Pick<Sale, "status" | "payment_status" | "payment_id">;
export function statusLabel(o: Pick<Paid, "status" | "payment_id">) {
  if (o.status === "rejected") return o.payment_id === AT_PICKUP ? "ملغي" : "مرفوض";
  return { new: "جديد", accepted: "قيد التحضير", ready: "جاهز", collected: "مكتمل" }[o.status];
}
export function paymentLabel(o: Paid) {
  if (o.payment_status === "pending") return "بانتظار الدفع";
  if (isOwed(o)) return "الدفع عند الاستلام";
  // The server marks it refunded although nothing was ever taken.
  if (o.status === "rejected" && o.payment_id === AT_PICKUP) return "لم يُدفع";
  if (o.payment_status === "refunded") return "تم الاسترداد";
  if (o.payment_status === "refund_failed") return "تعذّر الاسترداد";
  return needsReview(o) ? "لم يُسترد بعد" : "مدفوع";
}

export type Notice = {
  id: string;
  text: string;
  detail: string;
  urgent: boolean;
  /** The order it opens, or the filter that shows them all. */
  order?: string;
  only?: QueueFilter["only"];
};

/** What waits for an answer now: money first, then the longest waiting. More than three alike become one line. */
export function noticesOf(
  orders: QueueOrder[],
  now: number,
  ops: Operations,
  delays: boolean,
): Notice[] {
  const about = (o: QueueOrder, text: string, urgent: boolean): Notice => ({
    id: o.id,
    order: o.id,
    text,
    detail: o.customer_name,
    urgent,
  });
  const group = (
    only: "review" | "new" | "late",
    text: string,
    urgent: boolean,
    list: Notice[],
  ): Notice[] =>
    list.length > 3
      ? [{ id: only, only, text: `${text}: ${list.length}`, detail: "اضغط لعرضها", urgent }]
      : list;
  const wait = (o: QueueOrder) => timing(o, now, ops);
  const waiting = queueOf(orders, { ...noFilter, sort: "waiting" }, now, ops);
  const fresh = waiting.filter((o) => o.status === "new");
  const late = waiting.filter((o) => o.status === "accepted" && isLate(wait(o).health));
  return [
    ...group(
      "review",
      "طلبات لم يُعَد مبلغها",
      true,
      orders.filter(needsReview).map((o) => about(o, `الطلب ${o.order_no}: لم يُعَد المبلغ`, true)),
    ),
    ...group(
      "new",
      "طلبات تنتظر القبول",
      fresh.some((o) => isLate(wait(o).health)),
      fresh.map((o) =>
        isLate(wait(o).health)
          ? about(o, `الطلب ${o.order_no} ينتظر القبول منذ ${formatSpan(wait(o).seconds!)}`, true)
          : about(o, `طلب جديد ${o.order_no}`, false),
      ),
    ),
    ...(delays
      ? group(
          "late",
          "طلبات تأخر تحضيرها",
          true,
          late.map((o) =>
            about(
              o,
              `الطلب ${o.order_no} في التحضير منذ ${formatSpan(wait(o).seconds!)}`,
              wait(o).health === "critical",
            ),
          ),
        )
      : []),
  ];
}

/** What the panel knows about its own connection. `age` and `took` in milliseconds. */
export function linkState(s: {
  online: boolean;
  live: boolean;
  failed: boolean;
  age: number;
  took: number;
}) {
  if (!s.online) return "off" as const;
  // The list is read every 30 seconds, so two reads were missed.
  if (s.age > 75_000) return "stale" as const;
  if (s.failed || !s.live) return "again" as const;
  return s.took > 3000 ? ("weak" as const) : ("live" as const);
}

// The order's history.

export type OrderEvent = { event: string; actor: string | null; created_at: string };
export type Step = {
  name: string;
  at: string | null;
  by: string | null;
  money: boolean;
  bad?: boolean;
  /** Seconds since the step before it. */
  gap: number | null;
};

/** Only what is saved: a time nobody recorded stays empty, and so does a name. */
export function timelineOf(
  o: Paid &
    Timed & {
      created_at: string;
      reject_reason: string | null;
    },
  events: OrderEvent[],
): Step[] {
  const atPickup = o.payment_id === AT_PICKUP;
  const by = (event: string) => events.find((e) => e.event === event)?.actor ?? null;
  const step = (
    name: string,
    at: string | null | undefined,
    event: string | null = null,
    money = false,
  ): Omit<Step, "gap"> => ({ name, at: at ?? null, by: event && by(event), money });

  const steps = [
    step("أُنشئ الطلب", o.created_at),
    atPickup
      ? step("وصل الطلب للفرع", o.paid_at)
      : step("تأكد الدفع ووصل الطلب للفرع", o.paid_at, null, true),
    step("قُبل الطلب وبدأ التحضير", o.accepted_at, "accepted"),
    step("الطلب جاهز", o.ready_at, "ready"),
  ].filter((s) => s.at);

  if (o.status === "collected")
    steps.push(
      step(
        o.fulfilment === "delivery"
          ? "سُلّم للمندوب"
          : atPickup
            ? "سُلّم الطلب وحُصّل المبلغ"
            : "سُلّم الطلب للعميل",
        o.closed_at,
        "collected",
      ),
    );
  if (o.status === "rejected") {
    const reason = o.reject_reason ? `: ${o.reject_reason}` : "";
    steps.push(
      step(`${atPickup ? "أُلغي الطلب" : "رُفض الطلب"}${reason}`, o.closed_at, "rejected"),
    );
    if (!atPickup) {
      // The server asks for the money back in the same step as the rejection.
      steps.push(step("طُلب استرداد المبلغ", o.closed_at, null, true));
      const tries = events.filter((e) => e.event === "refunded" || e.event === "refund_failed");
      for (const e of tries)
        steps.push({
          name: e.event === "refunded" ? "أُعيد المبلغ للعميل" : "لم يكتمل الاسترداد",
          at: e.created_at,
          by: e.actor,
          money: true,
          bad: e.event !== "refunded",
        });
      // Orders from before the events were kept.
      if (!tries.length && o.payment_status !== "paid")
        steps.push({
          ...step(
            o.payment_status === "refunded" ? "أُعيد المبلغ للعميل" : "لم يكتمل الاسترداد",
            null,
            null,
            true,
          ),
          bad: o.payment_status !== "refunded",
        });
    }
  }
  return steps.map((s, i) => ({
    ...s,
    gap: i ? between(time(steps[i - 1]!.at), time(s.at)) : null,
  }));
}
