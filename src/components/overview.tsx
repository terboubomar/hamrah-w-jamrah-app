// «نظرة عامة»: the figures of the period, what needs someone now, and a way into the orders behind each of them.
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  ChartNoAxesColumn,
  ChefHat,
  CircleAlert,
  CircleCheck,
  CircleX,
  Info,
  Receipt,
  ShoppingBag,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { BarChart, Breakdown } from "@/components/charts";
import { SectionHeader, StatusIndicator, Status, SURFACE } from "@/components/panel";
import { Fact, Frame, Kpi, KpiRow, useReport } from "@/components/report-parts";
import { useNow } from "@/hooks/use-panel";
import { top, usePlace, type Place } from "@/hooks/use-place";
import { orderTypes } from "@/lib/admin";
import { timing, type Operations, type QueueOrder } from "@/lib/operations";
import {
  addDays,
  addMonths,
  businessDate,
  daysBetween,
  hourName,
  monthName,
  resolve,
  shortDate,
  weekday,
  weekdays,
  type Range,
} from "@/lib/period";
import {
  alerts,
  average,
  finished,
  heatNames,
  heatUnits,
  heatValue,
  insights,
  metrics,
  severityNames,
  show,
  stepsFor,
  type Alert,
  type Cell,
  type HeatMetric,
  type Kind,
  type List,
  type MetricKey,
  type Point,
  type Severity,
  type Step,
  type Summary,
} from "@/lib/reports";
import { overviewFn } from "@/lib/reports.functions";

/** The address of the orders behind a figure. */
export const behind = (
  place: Place,
  list: List,
  more: Record<string, string | number | null | undefined> = {},
) => place.link("reports/records", { list, ...more });
export const metricLink = (place: Place, key: MetricKey) =>
  metrics[key].list ? behind(place, metrics[key].list!) : place.link("reports/customers");

/** The days one bar stands for, inside the period. */
function barRange(at: string, step: Step, range: Range): Range {
  const from = at.slice(0, 10);
  const end =
    step === "week"
      ? addDays(from, 6)
      : step === "month"
        ? addDays(addMonths(`${from.slice(0, 7)}-01`, 1), -1)
        : from;
  return { from: from < range.from ? range.from : from, to: end > range.to ? range.to : end };
}
const barName = (at: string, step: Step) => {
  const day = at.slice(0, 10);
  return step === "month"
    ? monthName(day.slice(0, 7))
    : step === "week"
      ? `أسبوع ${shortDate(day)}`
      : step === "day"
        ? `${weekdays[weekday(day)]} ${shortDate(day)}`
        : `${shortDate(day)}، ${hourName(Number(at.slice(11)))}`;
};

/** Bars of a series. Before the first order ever there is no record, which is not the same as no sales. */
export function seriesBars(
  series: { now: Point[]; before: Point[] | null },
  value: (p: Point) => number | null,
  {
    step,
    range,
    since,
    place,
    list,
    more = {},
  }: {
    step: Step;
    range: Range;
    since: string | null;
    place: Place;
    list: List;
    more?: Record<string, string>;
  },
) {
  const first = since ? businessDate(Date.parse(since)) : null;
  const long = daysBetween(range.from, range.to) > 0;
  return series.now.map((p, i) => {
    const days = barRange(p.at, step, range);
    const old = series.before?.[i];
    return {
      key: p.at,
      label:
        step === "hour" && !long
          ? hourName(Number(p.at.slice(11)))
          : step === "month"
            ? monthName(p.at.slice(0, 7)).split(" ")[0]!
            : shortDate(p.at.slice(0, 10)),
      name: barName(p.at, step),
      value: !first || days.to < first ? null : value(p),
      before: old && value(old),
      href: behind(place, list, {
        p: null,
        from: days.from,
        to: days.to,
        hour: step === "hour" ? Number(p.at.slice(11)) : null,
        ...more,
      }),
    };
  });
}

export const kindRows = (s: Summary, place: Place) =>
  (["pickup", "car", "delivery"] satisfies Kind[]).map((kind) => {
    const k = s.kinds[kind] ?? { orders: 0, total: 0 };
    return {
      name: orderTypes[kind],
      value: k.total,
      text: `${k.orders} · ${show("money", k.total)}`,
      href: behind(place, "sales", { kind }),
    };
  });

export const heatCell =
  (cells: Cell[], metric: HeatMetric, place: Place, per?: number[]) =>
  (day: number, hour: number) => {
    const c = cells.find((x) => x.day === day && x.hour === hour) ?? {
      day,
      hour,
      orders: 0,
      total: 0,
      prepare_sum: 0,
      prepare_orders: 0,
      finished: 0,
      rejected: 0,
    };
    // A weekday that is not in the period has no activity to speak of.
    const seen = per ? per[day]! : 1;
    const sums = metric === "orders" || metric === "total";
    const raw = heatValue(c, metric);
    const value = raw === null || (per && sums && !seen) ? null : sums && per ? raw / seen : raw;
    const shown =
      value === null
        ? "لا توجد بيانات كافية"
        : metric === "orders" && per
          ? `${Math.round(value * 10) / 10} طلب في اليوم`
          : show(heatUnits[metric], metric === "total" ? Math.round(value) : value);
    const list: List =
      metric === "prepare" ? "prepared" : metric === "rejection" ? "arrived" : "sales";
    return {
      value,
      text: `${heatNames[metric]} ${shown}${metric === "orders" ? "" : `، الطلبات ${c.orders}`}`,
      href: behind(place, list, { weekday: day, hour }),
    };
  };

const looks: Record<Severity, { icon: LucideIcon; look: string }> = {
  critical: { icon: CircleAlert, look: "text-destructive" },
  warning: { icon: TriangleAlert, look: "text-warning" },
  info: { icon: Info, look: "text-info" },
};

function Attention({ list, place }: { list: Alert[]; place: Place }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 4);
  return (
    <section className={`min-w-0 p-5 ${SURFACE}`}>
      <h2 className="mb-1 text-xl font-bold">يحتاج إلى انتباهك</h2>
      {list.length === 0 ? (
        <p className="flex items-center gap-2 py-4 text-muted-foreground">
          <CircleCheck aria-hidden className="size-5 text-success" />
          لا يوجد ما يحتاج إلى إجراء الآن.
        </p>
      ) : (
        <ul className="divide-y">
          {shown.map((a) => {
            const { icon: Icon, look } = looks[a.severity];
            const live = a.to === "orders" || a.to === "menu";
            return (
              <li key={a.id} className="flex gap-3 py-3">
                <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${look}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.text}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className={`font-semibold ${look}`}>{severityNames[a.severity]}</span>
                    {" · "}
                    {a.when}. {a.reason}
                  </p>
                  <a
                    href={live ? `#${a.to}` : place.link(a.to)}
                    onClick={top}
                    className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline"
                  >
                    {a.action}
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 4 && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="min-h-11 cursor-pointer font-semibold text-brand hover:underline"
        >
          {all ? "عرض أقل" : `عرض الكل (${list.length})`}
        </button>
      )}
    </section>
  );
}

export function Overview({
  orders,
  ops,
  isOpen,
}: {
  orders: QueueOrder[];
  ops: Operations;
  isOpen: boolean | undefined;
}) {
  const place = usePlace("home");
  const load = useServerFn(overviewFn);
  const clock = useNow(15_000);
  const { range } = resolve(place.period, place.now);
  const step = stepsFor(range)[0]!;
  const report = useReport(["overview", place.period, step], () =>
    load({ data: { period: place.period, step } }),
  );
  const d = report.data;
  const kpi = (metric: MetricKey, icon: LucideIcon) =>
    d && (
      <Kpi
        key={metric}
        metric={metric}
        icon={icon}
        now={d.summary.now}
        before={d.summary.before}
        href={metricLink(place, metric)}
      />
    );
  const timed = orders.map((o) => ({ status: o.status, ...timing(o, clock, ops) }));
  const s = d?.summary.now;
  const found = d
    ? alerts({
        now: d.summary.now,
        before: d.summary.before,
        finance: d.finance,
        late: timed.filter((t) => t.health === "critical" && t.status !== "ready").length,
        waiting: timed.filter((t) => t.status === "ready").length,
        soldOut: d.best.filter((p) => p.active === false).map((p) => p.name),
        missingClosings: d.missingClosings,
        targets: d.targets,
        clock,
        test: d.test,
      })
    : [];
  const said = d ? insights(d.summary.now, d.summary.before, d.hours) : [];
  const most = d ? Math.max(...d.best.map((p) => p.total), 1) : 1;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="text-lg font-bold">حمرة وجمرة</p>
        {isOpen !== undefined && (
          <StatusIndicator tone={isOpen ? "good" : "bad"} className="text-muted-foreground">
            {isOpen ? "الفرع مفتوح للطلبات الآن" : "الطلبات متوقفة الآن"}
          </StatusIndicator>
        )}
      </div>
      <Frame
        place={place}
        answer={d}
        error={report.error}
        since={s?.since ?? null}
        old={report.isPlaceholderData}
        exported={{ report: "full", period: place.period }}
      >
        {!d || !s ? (
          <Status error={report.error} retry={() => void report.refetch()} />
        ) : (
          <>
            <KpiRow label="الأرقام المالية">
              {kpi("gross", Banknote)}
              {kpi("orders", ShoppingBag)}
              {kpi("average", Receipt)}
              {kpi("net", ChartNoAxesColumn)}
            </KpiRow>
            <KpiRow label="أرقام التشغيل والعملاء">
              {kpi("completed", CircleCheck)}
              {kpi("prepare", ChefHat)}
              {kpi("rejection", CircleX)}
              {kpi("returning", Users)}
            </KpiRow>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @5xl:grid-cols-[minmax(0,13fr)_minmax(0,7fr)]">
              <BarChart
                title="إجمالي المبيعات"
                unit="money"
                valueName="المبيعات"
                compared={d.series.before !== null}
                bars={seriesBars(d.series, (p) => p.gross, {
                  step,
                  range: d.period.range,
                  since: s.since,
                  place,
                  list: "gross",
                })}
              >
                <a
                  href={place.link("reports/sales")}
                  onClick={top}
                  className="ms-auto flex min-h-11 items-center font-semibold text-brand hover:underline"
                >
                  تحليل المبيعات
                </a>
              </BarChart>
              <Breakdown
                title="طريقة الاستلام"
                rows={kindRows(s, place)}
                note="من مبالغ الطلبات المحتسبة."
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @5xl:grid-cols-2">
              <section className={`min-w-0 p-5 ${SURFACE}`}>
                <SectionHeader title="أداء التشغيل">
                  <a
                    href={place.link("reports/operations")}
                    onClick={top}
                    className="flex min-h-11 items-center font-semibold text-brand hover:underline"
                  >
                    تحليل التشغيل
                  </a>
                </SectionHeader>
                <dl className="grid grid-cols-2 gap-x-5 divide-y *:border-t-0 @xl:grid-cols-3">
                  <Fact name="وصلت الفرع" value={s.arrived} />
                  <Fact
                    name="نسبة الإكمال"
                    value={show("rate", metrics.completion.value(s))}
                    detail={`${s.completed} من ${finished(s)}`}
                  />
                  <Fact name="مفتوحة الآن" value={s.open} />
                  <Fact
                    name="ألغاها العميل"
                    value={s.cancelled}
                    detail={show("rate", metrics.cancellation.value(s))}
                  />
                  <Fact
                    name="لم يحضر العميل"
                    value={s.no_show}
                    detail={show("rate", metrics.no_show.value(s))}
                  />
                  <Fact name="إيراد التوصيل" value={show("money", s.delivery)} />
                </dl>
                {said.length > 0 && (
                  <>
                    <h3 className="mt-4 border-t pt-4 font-bold">ماذا تقول الأرقام</h3>
                    <ul className="mt-1 list-disc space-y-1 ps-5">
                      {said.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
              <Attention list={found} place={place} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @5xl:grid-cols-2">
              <section className={`min-w-0 p-5 ${SURFACE}`}>
                <SectionHeader title="الأكثر مبيعًا">
                  <a
                    href={place.link("reports/products")}
                    onClick={top}
                    className="flex min-h-11 items-center font-semibold text-brand hover:underline"
                  >
                    كل المنتجات
                  </a>
                </SectionHeader>
                {d.best.length === 0 ? (
                  <p className="text-muted-foreground">لا توجد مبيعات في هذه الفترة.</p>
                ) : (
                  <ol>
                    {d.best.map((p) => (
                      <li key={p.item}>
                        <a
                          href={behind(place, "sales", { item: p.item })}
                          onClick={top}
                          className="-mx-2 block min-h-11 rounded-lg px-2 py-2 hover:bg-accent"
                        >
                          <span className="flex flex-wrap items-baseline gap-x-3">
                            <span className="flex-1 font-semibold">{p.name}</span>
                            <span className="tabular-nums text-muted-foreground">
                              {p.quantity} قطعة
                            </span>
                            <span className="font-bold tabular-nums">{show("money", p.total)}</span>
                          </span>
                          <span
                            aria-hidden
                            className="mt-1.5 block h-2 overflow-hidden rounded-full bg-muted"
                          >
                            <span
                              className="block h-full rounded-full bg-foreground"
                              style={{ width: `${(p.total / most) * 100}%` }}
                            />
                          </span>
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
              <BarChart
                title="ساعات الذروة"
                unit="count"
                valueName="الطلبات"
                bars={Array.from({ length: 24 }, (_, hour) => ({
                  key: String(hour),
                  label: hourName(hour),
                  name: `الساعة ${hourName(hour)}`,
                  value: d.hours.filter((c) => c.hour === hour).reduce((n, c) => n + c.orders, 0),
                  href: behind(place, "sales", { hour }),
                }))}
              >
                <a
                  href={place.link("reports/hours")}
                  onClick={top}
                  className="flex min-h-11 items-center font-semibold text-brand hover:underline"
                >
                  كل يوم وساعة
                </a>
              </BarChart>
            </div>
          </>
        )}
      </Frame>
    </div>
  );
}
