import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { dateText, periodInput } from "./period";
import { REPORT_KEYS } from "./report-list";
import { CASE_STATES, LISTS, listFilter, matchNames, targetInput, type MatchKind } from "./reports";

// Every function here is for admins only, and the server checks that on each call.
// POST throughout, so no phone number or payment reference ends up in a web address or its log.

async function admin(userId: string) {
  const { assertRole } = await import("./admin.server");
  const by = await assertRole(userId, "admin");
  return { ...(await import("./reports.server")), by };
}

const page = z.number().int().min(0).max(10_000);
const step = z.enum(["hour", "day", "week", "month"]);
const onePeriod = z.object({ period: periodInput });

/** Whether database/reports.sql is applied. */
export const reportsReadyFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await admin(context.userId)).reportsReady());

export const overviewFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod.extend({ step }))
  .handler(async ({ data, context }) =>
    (await admin(context.userId)).overview(data.period, data.step),
  );

export const salesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod.extend({ step, item: z.string().max(80).optional() }))
  .handler(async ({ data, context }) =>
    (await admin(context.userId)).sales(data.period, data.step, data.item),
  );

export const hoursFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).hours(data.period));

export const operationsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).operations(data.period));

export const productsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).products(data.period));

export const customerReportFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).customers(data.period));

export const financeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).finance(data.period));

export const recordsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod.extend({ list: z.enum(LISTS), filter: listFilter, page }))
  .handler(async ({ data, context }) => (await admin(context.userId)).records(data));

export const paymentFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.string().min(1).max(100) }))
  .handler(async ({ data, context }) => (await admin(context.userId)).payment(data.id));

const matchKind = z.enum(Object.keys(matchNames) as [MatchKind, ...MatchKind[]]);
export const matchesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod.extend({ kind: matchKind.nullable(), page }))
  .handler(async ({ data, context }) => (await admin(context.userId)).matches(data));

export const settlementsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => (await admin(context.userId)).settlements(data.period));

export const startSyncFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(onePeriod)
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    return server.startSync(data.period, server.by);
  });

export const continueSyncFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data, context }) => (await admin(context.userId)).continueSync(data.id));

const caseState = z.enum(CASE_STATES);
export const casesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ status: caseState.nullable(), page }))
  .handler(async ({ data, context }) => (await admin(context.userId)).cases(data));

const note = z.string().trim().max(500);
export const reviewCaseFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z
      .object({ id: z.number().int().positive(), seen: caseState, status: caseState, note })
      // Closing a difference always says how.
      .refine((c) => c.status !== "resolved" || c.note.length >= 3, { path: ["note"] }),
  )
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    await server.reviewCase(data, server.by);
    return { ok: true };
  });

export const closingFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ date: dateText }))
  .handler(async ({ data, context }) => (await admin(context.userId)).closing(data.date));

export const closeDayFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      date: dateText,
      seen: z.number().int().nullable(),
      declared: z.number().int().min(0).max(100_000_000).nullable(),
      note,
    }),
  )
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    await server.closeDay(data, server.by);
    return { ok: true };
  });

export const reopenDayFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ date: dateText, seen: z.number().int(), note: note.min(3) }))
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    await server.reopenDay(data, server.by);
    return { ok: true };
  });

export const targetsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await admin(context.userId)).targets());

export const setTargetFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(targetInput)
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    await server.setTarget(data, server.by);
    return { ok: true };
  });

export const exportedFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => (await admin(context.userId)).exported());

/** The figures of a file. The panel only writes them as Excel, CSV or paper. */
export const exportReportFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    onePeriod.extend({
      report: z.enum(REPORT_KEYS),
      format: z.enum(["xlsx", "csv", "print"]),
      filter: listFilter,
      list: z.enum(LISTS).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const server = await admin(context.userId);
    const { buildWorkbook } = await import("./report-files.server");
    const { book, rows } = await buildWorkbook(data);
    await server.noteExport({
      report: data.report,
      format: data.format,
      period: `${data.period.from} ${data.period.to}`,
      rows,
      by: server.by,
    });
    return book;
  });
