import {
  isConfigured,
  isTestMode,
  listPayments,
  listSettlements,
  settlementLines,
} from "./moyasar.server";
import { readOperations } from "./operations";
import { db } from "./orders.server";
import { addDays, businessDate, dayStart, resolve, type Period, type Span } from "./period";
import {
  netSales,
  progress,
  targetActual,
  targetFor,
  targetRange,
  targetUnit,
  targetValue,
  show,
  TARGET_PERIODS,
  TARGETS,
  type Case,
  type CaseState,
  type Cell,
  type CustomersReport,
  type Finance,
  type FoundPage,
  type List,
  type ListFilter,
  type MatchKind,
  type MatchPage,
  type OperationsReport,
  type Point,
  type ProductsReport,
  type Rejection,
  type Settlement,
  type Step,
  type Summary,
  type Target,
  type TargetMetric,
  type TargetPeriod,
} from "./reports";

// Runs the functions of database/reports.sql. Every figure comes from there, and nothing here adds up orders.

/** Postgres and its API have different words for a function that is not there yet. */
const MISSING = ["42883", "PGRST202"];
async function run<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(MISSING.includes(error.code) ? "not_ready" : error.message);
  return data as T;
}

/** False until database/reports.sql is applied. */
export async function reportsReady() {
  try {
    await run("target_list");
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "not_ready") return false;
    throw error;
  }
}

const iso = (time: number) => new Date(time).toISOString();
const within = (span: Span) => ({
  p_from: iso(span.from),
  p_to: iso(span.to),
  p_test: isTestMode(),
});

export const summaryOf = (span: Span) => run<Summary>("report_summary", within(span));
const seriesOf = (span: Span, step: Step, item?: string) =>
  run<Point[]>("report_series", { ...within(span), p_step: step, p_item: item ?? null });
const hoursOf = (span: Span) => run<Cell[]>("report_hours", within(span));
const productsOf = (span: Span) => run<ProductsReport>("report_products", within(span));
const financeOf = (span: Span) => run<Finance>("report_finance", within(span));
const targetsOf = () => run<Target[]>("target_list");

/** Every answer says when it was made and whether the money in it is real. */
const answer = <T extends object>(period: Period, now: number, data: T) => ({
  ...data,
  period: resolve(period, now),
  asOf: iso(now),
  test: isTestMode(),
});

const both = async <T>(period: Period, now: number, load: (span: Span) => Promise<T>) => {
  const { span, before } = resolve(period, now);
  const [current, previous] = await Promise.all([load(span), before ? load(before.span) : null]);
  return { now: current, before: previous };
};

export async function overview(period: Period, step: Step, now = Date.now()) {
  const { span } = resolve(period, now);
  const today = businessDate(now);
  const [summary, series, hours, products, finance, targets, missing] = await Promise.all([
    both(period, now, summaryOf),
    both(period, now, (s) => seriesOf(s, step)),
    hoursOf(span),
    productsOf(span),
    financeOf(span),
    targetsOf(),
    run<string[]>("closing_missing", {
      p_from: addDays(today, -7),
      p_to: today,
      p_test: isTestMode(),
    }),
  ]);
  return answer(period, now, {
    summary,
    series,
    hours,
    finance,
    best: products.products.slice(0, 6),
    targets: await lastTargets(targets, now),
    missingClosings: missing,
  });
}

/** How the last finished day, week and month did against the target they had. */
async function lastTargets(list: Target[], now: number) {
  const results = await Promise.all(
    TARGET_PERIODS.map(async (period) => {
      const range = targetRange(period, addDays(targetRange(period, businessDate(now)).from, -1));
      const set = TARGETS.map((metric) => ({
        metric,
        target: targetFor(list, metric, period, range.from),
      })).filter((t): t is { metric: TargetMetric; target: number } => t.target !== null);
      if (!set.length) return [];
      const summary = await summaryOf({
        from: dayStart(range.from),
        to: dayStart(addDays(range.to, 1)),
      });
      return set.map(({ metric, target }) => {
        const actual = targetActual(metric, summary);
        const { met } = progress(metric, target, actual, range, now);
        const unit = targetUnit(metric);
        return {
          metric,
          period,
          // A day without orders has no average, and that is not a missed target.
          met: met || actual === null,
          text: `${show(unit, actual)} من ${show(unit, targetValue(metric, target))}`,
        };
      });
    }),
  );
  return results.flat();
}

export async function sales(period: Period, step: Step, item?: string, now = Date.now()) {
  const { span } = resolve(period, now);
  const [summary, series, hours] = await Promise.all([
    both(period, now, summaryOf),
    both(period, now, (s) => seriesOf(s, step, item)),
    hoursOf(span),
  ]);
  return answer(period, now, { summary, series, hours });
}

export async function hours(period: Period, now = Date.now()) {
  return answer(period, now, { cells: await hoursOf(resolve(period, now).span) });
}

export async function operations(period: Period, now = Date.now()) {
  const { span } = resolve(period, now);
  const row = await db.from("store_settings").select("*").single();
  if (row.error) throw new Error(row.error.message);
  const ops = readOperations((row.data as { operations?: unknown }).operations);
  const limits = {
    accept: ops.accept[0],
    prepare: ops.prepare[0],
    collect: ops.collect[0],
    handover: ops.handover[0],
  };
  const load = (s: Span) =>
    run<OperationsReport>("report_operations", {
      ...within(s),
      p_limits: [limits.accept, limits.prepare, limits.collect, limits.handover],
    });
  const [summary, report, rejections] = await Promise.all([
    both(period, now, summaryOf),
    both(period, now, load),
    run<Rejection[]>("report_rejections", within(span)),
  ]);
  return answer(period, now, { summary, report, rejections, limits });
}

export async function products(period: Period, now = Date.now()) {
  return answer(period, now, await both(period, now, productsOf));
}

export async function customers(period: Period, now = Date.now()) {
  return answer(
    period,
    now,
    await both(period, now, (s) =>
      run<CustomersReport>("report_customers", { ...within(s), p_now: iso(now) }),
    ),
  );
}

export async function finance(period: Period, now = Date.now()) {
  const [summary, money] = await Promise.all([
    both(period, now, summaryOf),
    both(period, now, financeOf),
  ]);
  return answer(period, now, { summary, money, configured: isConfigured() });
}

export const PAGE = 50;
export async function records(
  input: { period: Period; list: List; filter: ListFilter; page: number },
  now = Date.now(),
) {
  const { span } = resolve(input.period, now);
  const [found, summary] = await Promise.all([
    run<FoundPage>("report_orders", {
      ...within(span),
      p_list: input.list,
      p_filter: input.filter,
      p_limit: PAGE,
      p_offset: input.page * PAGE,
    }),
    // Net sales come from two lists, so each of them shows the other's sum.
    input.list === "gross" || input.list === "reversed" ? summaryOf(span) : null,
  ]);
  return answer(input.period, now, {
    ...found,
    pages: Math.ceil(found.total / PAGE),
    net: summary && { gross: summary.gross, reversed: summary.reversed, net: netSales(summary) },
  });
}

export type PaymentDetail = {
  payment: {
    id: string;
    status: string;
    amount: number;
    fee: number | null;
    refunded: number;
    refunded_at: string | null;
    method: string | null;
    created_at: string;
    synced_at: string;
  } | null;
  lines: {
    settlement_id: string;
    type: string;
    payment_amount: number | null;
    amount: number;
    fee: number;
    settled_at: string;
  }[];
  events: { event: string; actor: string | null; at: string }[];
};
export const payment = (id: string) => run<PaymentDetail>("report_payment", { p_id: id });

export async function matches(
  input: { period: Period; kind: MatchKind | null; page: number },
  now = Date.now(),
) {
  const { span } = resolve(input.period, now);
  const [found, money] = await Promise.all([
    run<MatchPage>("report_reconciliation", {
      ...within(span),
      p_kind: input.kind,
      p_limit: PAGE,
      p_offset: input.page * PAGE,
    }),
    financeOf(span),
  ]);
  return answer(input.period, now, {
    ...found,
    pages: Math.ceil(found.total / PAGE),
    sync: money.sync,
    configured: isConfigured(),
  });
}

export async function settlements(period: Period, now = Date.now()) {
  const { span } = resolve(period, now);
  const [rows, money] = await Promise.all([
    run<Settlement[]>("report_settlements", within(span)),
    financeOf(span),
  ]);
  return answer(period, now, { rows, money, configured: isConfigured() });
}

// Reading Moyasar.

export async function startSync(period: Period, by: string, now = Date.now()) {
  if (!isConfigured()) throw new Error("not_configured");
  const { span } = resolve(period, now);
  const id = await run<number>("sync_start", {
    // The customer may pay up to 20 minutes after ordering, so the payments from a day before are read too.
    p_from: iso(span.from - 86_400_000),
    p_to: iso(now),
    p_test: isTestMode(),
    p_actor: by,
  });
  return { id };
}

type Sync = {
  id: number;
  from_at: string;
  to_at: string;
  test: boolean;
  stage: "payments" | "settlements" | "done";
  page: number;
};
/** One short piece of the reading, so no request runs long. The panel asks again until it is done. */
export async function continueSync(id: number) {
  const sync = await run<Sync | null>("sync_read", { p_id: id });
  if (!sync) throw new Error("not_found");
  if (sync.stage === "done") return { done: true, found: 0, page: sync.page, stage: sync.stage };
  if (sync.test !== isTestMode()) throw new Error("key_changed");

  if (sync.stage === "payments") {
    let page = sync.page;
    for (let i = 0; i < 10; i++) {
      const { payments, next } = await listPayments(sync.from_at, sync.to_at, page);
      await run("sync_payments", { p_id: id, p_payments: payments, p_next: next });
      if (!next) return { done: false, found: 0, page, stage: "settlements" as const };
      page = next;
    }
    return { done: false, found: 0, page, stage: sync.stage };
  }

  const found = await listSettlements(sync.from_at, sync.to_at, sync.page);
  let next = found?.next ?? null;
  if (found) {
    const ids = found.settlements.map((s) => s.id);
    const known = new Set(await run<string[]>("sync_known", { p_ids: ids }));
    const fresh = found.settlements.filter((s) => !known.has(s.id));
    for (const s of fresh.slice(0, 3))
      await run("sync_settlement", {
        p_id: id,
        p_settlement: {
          id: s.id,
          amount: s.amount,
          fee: s.fee,
          currency: s.currency,
          lines: s.settlement_count,
          created_at: s.created_at,
        },
        p_lines: await settlementLines(s.id),
      });
    // The same page again until all of it is stored. One that never gets complete is not asked for twice.
    if (fresh.length > 3) next = sync.page;
  }
  const differences = await run<number>("sync_next", {
    p_id: id,
    p_next: next,
    p_settlements_ok: found !== null,
  });
  return {
    done: next === null,
    found: differences,
    page: sync.page,
    stage: "settlements" as const,
  };
}

export async function cases(input: { status: CaseState | null; page: number }) {
  const found = await run<{
    total: number;
    counts: Partial<Record<CaseState, number>>;
    rows: Case[];
  }>("case_list", {
    p_test: isTestMode(),
    p_status: input.status,
    p_limit: PAGE,
    p_offset: input.page * PAGE,
  });
  return { ...found, pages: Math.ceil(found.total / PAGE), test: isTestMode() };
}

export async function reviewCase(
  input: { id: number; seen: CaseState; status: CaseState; note: string },
  by: string,
) {
  const saved = await run<boolean>("case_review", {
    p_id: input.id,
    p_seen: input.seen,
    p_status: input.status,
    p_note: input.note,
    p_actor: by,
  });
  if (!saved) throw new Error("changed");
}

// Daily closing.

export type Snapshot = {
  from: string;
  to: string;
  completed: number;
  gross: number;
  net: number;
  electronic: number;
  electronic_orders: number;
  at_pickup: number;
  at_pickup_orders: number;
  refunded: number;
  refunded_orders: number;
  failed: number;
  failed_orders: number;
  pending: number;
  pending_orders: number;
  owed: number;
  owed_orders: number;
  open: number;
  cases: number;
};
export type Closing = {
  id: number;
  business_date: string;
  kind: "closed" | "reopened";
  snapshot: Snapshot | null;
  declared: number | null;
  note: string | null;
  actor: string;
  created_at: string;
};

/** The figures of one business day as the database has them now. */
async function daySnapshot(date: string): Promise<Snapshot> {
  const span = { from: dayStart(date), to: dayStart(addDays(date, 1)) };
  const [s, f, owed] = await Promise.all([
    summaryOf(span),
    financeOf(span),
    // Only this day's own orders. The payments page shows everything still owed.
    run<FoundPage>("report_orders", {
      ...within(span),
      p_list: "arrived",
      p_filter: { method: "pickup" },
      p_limit: 1000,
      p_offset: 0,
    }),
  ]);
  const open = owed.rows.filter((o) => o.outcome === "open");
  return {
    from: iso(span.from),
    to: iso(span.to),
    completed: s.completed,
    gross: s.gross,
    net: netSales(s),
    electronic: s.electronic,
    electronic_orders: s.electronic_orders,
    at_pickup: s.at_pickup,
    at_pickup_orders: s.at_pickup_orders,
    refunded: f.refunded,
    refunded_orders: f.refunded_orders,
    failed: f.failed,
    failed_orders: f.failed_orders,
    pending: f.pending,
    pending_orders: f.pending_orders,
    owed: open.reduce((n, o) => n + o.total, 0),
    owed_orders: open.length,
    open: s.open,
    cases: f.cases,
  };
}

export async function closing(date: string, now = Date.now()) {
  const [current, history, missing] = await Promise.all([
    daySnapshot(date),
    run<Closing[]>("closing_list", { p_date: date, p_limit: 50 }),
    run<string[]>("closing_missing", {
      p_from: addDays(businessDate(now), -30),
      p_to: businessDate(now),
      p_test: isTestMode(),
    }),
  ]);
  return {
    date,
    current,
    history,
    missing,
    /** A day that is still running cannot be closed. */
    over: dayStart(addDays(date, 1)) <= now,
    asOf: iso(now),
    test: isTestMode(),
  };
}

/** The server reads the figures again at this moment. What the panel showed is never stored. */
export async function closeDay(
  input: { date: string; seen: number | null; declared: number | null; note: string },
  by: string,
  now = Date.now(),
) {
  if (dayStart(addDays(input.date, 1)) > now) throw new Error("day_running");
  const snapshot = await daySnapshot(input.date);
  const difference = input.declared === null ? 0 : input.declared - snapshot.at_pickup;
  const unsettled =
    snapshot.open || snapshot.cases || snapshot.failed_orders || snapshot.pending_orders;
  if ((difference !== 0 || unsettled || input.declared === null) && input.note.trim().length < 3)
    throw new Error("note_needed");
  const saved = await run<boolean>("closing_add", {
    p_date: input.date,
    p_kind: "closed",
    p_seen: input.seen,
    p_snapshot: snapshot,
    p_declared: input.declared,
    p_note: input.note,
    p_actor: by,
  });
  if (!saved) throw new Error("changed");
}

export async function reopenDay(input: { date: string; seen: number; note: string }, by: string) {
  const saved = await run<boolean>("closing_add", {
    p_date: input.date,
    p_kind: "reopened",
    p_seen: input.seen,
    p_snapshot: null,
    p_declared: null,
    p_note: input.note,
    p_actor: by,
  });
  if (!saved) throw new Error("changed");
}

// Targets.

export async function targets(now = Date.now()) {
  const list = await targetsOf();
  const today = businessDate(now);
  const rows = await Promise.all(
    TARGET_PERIODS.map(async (period) => {
      const range = targetRange(period, today);
      const summary = await summaryOf({ from: dayStart(range.from), to: now });
      return TARGETS.map((metric) => {
        const target = targetFor(list, metric, period, today);
        const actual = targetActual(metric, summary);
        return {
          metric,
          period,
          range,
          target,
          actual,
          progress: target === null ? null : progress(metric, target, actual, range, now),
        };
      });
    }),
  );
  return { rows: rows.flat(), history: list, asOf: iso(now), test: isTestMode() };
}

export async function setTarget(
  input: { metric: TargetMetric; period: TargetPeriod; value: number | null },
  by: string,
  now = Date.now(),
) {
  if (input.metric === "rejection" && input.value !== null && input.value > 10_000)
    throw new Error("invalid");
  await run("target_add", {
    p_metric: input.metric,
    p_period: input.period,
    p_value: input.value,
    // From the start of the day, week or month that is running. Older ones keep theirs.
    p_from: targetRange(input.period, businessDate(now)).from,
    p_actor: by,
  });
}

export type Exported = {
  id: number;
  report: string;
  format: string;
  period: string;
  row_count: number;
  actor: string;
  created_at: string;
};
export const exported = () => run<Exported[]>("export_list");
export const noteExport = (e: {
  report: string;
  format: string;
  period: string;
  rows: number;
  by: string;
}) =>
  run("export_add", {
    p_report: e.report,
    p_format: e.format,
    p_period: e.period,
    p_rows: e.rows,
    p_actor: e.by,
  });

/** Everything a list holds, for a file. */
const MOST = 20_000;
export async function everyRecord(
  period: Period,
  list: List,
  filter: ListFilter,
  now = Date.now(),
) {
  const { span } = resolve(period, now);
  const all: FoundPage = { total: 0, sum: 0, products: 0, delivery: 0, rows: [] };
  do {
    const page = await run<FoundPage>("report_orders", {
      ...within(span),
      p_list: list,
      p_filter: filter,
      p_limit: 5000,
      p_offset: all.rows.length,
    });
    Object.assign(all, { ...page, rows: [...all.rows, ...page.rows] });
    if (!page.rows.length) break;
  } while (all.rows.length < Math.min(all.total, MOST));
  return { ...all, cut: all.total > all.rows.length };
}
export async function everyMatch(period: Period, now = Date.now()) {
  const { span } = resolve(period, now);
  return run<MatchPage>("report_reconciliation", {
    ...within(span),
    p_kind: null,
    p_limit: MOST,
    p_offset: 0,
  });
}
export const everyCase = () =>
  run<{ rows: Case[] }>("case_list", {
    p_test: isTestMode(),
    p_status: null,
    p_limit: MOST,
    p_offset: 0,
  });
export const everyClosing = () => run<Closing[]>("closing_list", { p_date: null, p_limit: 1000 });
export const testState = async () => ({ test: isTestMode() });
