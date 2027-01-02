// «التقارير»: every report has its own address, and its figures open the orders behind them.
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDownWideNarrow, FileSpreadsheet, Inbox, Target as Aim, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Filter } from "@/components/admin";
import { BarChart, Breakdown, Heatmap } from "@/components/charts";
import { behind, heatCell, kindRows, metricLink, seriesBars } from "@/components/overview";
import {
  DataTable,
  DetailPanel,
  EmptyState,
  FilterBar,
  SearchInput,
  SectionHeader,
  Segments,
  Status,
  StatusBadge,
  SURFACE,
} from "@/components/panel";
import {
  ChangeText,
  Definition,
  ExportMenu,
  Fact,
  Frame,
  Kpi,
  KpiRow,
  moment,
  Pager,
  Tabs,
  useReport,
} from "@/components/report-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveFailed, useSaveOnce } from "@/hooks/use-panel";
import { top, usePlace, type Place } from "@/hooks/use-place";
import { orderTypes } from "@/lib/admin";
import { hourName, monthName, rangeName, resolve, weekdayCounts, weekdays } from "@/lib/period";
import { reportList, type ReportKey } from "@/lib/report-list";
import {
  average,
  change,
  finished,
  heatNames,
  heatUnits,
  hourSpan,
  heatValue,
  LIMITATIONS,
  listNames,
  LISTS,
  metrics,
  MIN_SAMPLE,
  netSales,
  peaks,
  percentName,
  ratio,
  sar,
  show,
  stepsFor,
  targetNames,
  targetPeriodNames,
  targetUnit,
  targetValue,
  type Cell,
  type Found,
  type HeatMetric,
  type List,
  type ListFilter,
  type OperationsReport,
  type StageKey,
  type Step,
  type TargetMetric,
  type TargetPeriod,
} from "@/lib/reports";
import {
  customerReportFn,
  exportedFn,
  hoursFn,
  operationsFn,
  productsFn,
  recordsFn,
  salesFn,
  setTargetFn,
  targetsFn,
} from "@/lib/reports.functions";

const tabs = [
  { value: "", name: "مركز التقارير" },
  { value: "sales", name: "المبيعات" },
  { value: "records", name: "الطلبات" },
  { value: "operations", name: "التشغيل" },
  { value: "products", name: "المنتجات" },
  { value: "customers", name: "العملاء" },
  { value: "hours", name: "ساعات الذروة" },
  { value: "targets", name: "أهداف المبيعات" },
  { value: "exported", name: "التقارير المصدرة" },
];

export function Reports() {
  const place = usePlace("reports");
  const Page =
    {
      sales: Sales,
      records: Records,
      operations: OperationsPage,
      products: Products,
      customers: Customers,
      hours: Hours,
      targets: Targets,
      exported: ExportLog,
    }[place.tab] ?? Catalogue;
  return (
    <div className="space-y-5">
      <Tabs label="التقارير" page="reports" place={place} tabs={tabs} />
      <Page place={place} />
    </div>
  );
}
type Props = { place: Place };

function Catalogue({ place }: Props) {
  const load = useServerFn(exportedFn);
  const done = useReport(["exported"], () => load());
  return (
    <Frame place={place} answer={undefined} error={null}>
      <SectionHeader title="مركز التقارير" />
      <ul className={`-mt-2 divide-y ${SURFACE}`}>
        {(Object.entries(reportList) as [ReportKey, (typeof reportList)[ReportKey]][]).map(
          ([key, r]) => {
            const last = done.data?.find((e) => e.report === key);
            return (
              <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1 basis-64">
                  <h3 className="font-bold">{r.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {r.text}
                    {last && ` آخر تصدير ${moment(last.created_at)}.`}
                  </p>
                </div>
                <Button asChild variant="ghost">
                  <a
                    href={place.link(r.page, key === "orders" ? { list: "arrived" } : {})}
                    onClick={top}
                    aria-label={`فتح ${r.name}`}
                  >
                    فتح
                  </a>
                </Button>
                <ExportMenu
                  request={{ report: key, period: place.period }}
                  name={`تصدير ${r.name}`}
                />
              </li>
            );
          },
        )}
      </ul>
      <section>
        <h2 className="mb-2 text-lg font-bold">حدود البيانات</h2>
        <ul className="list-disc space-y-1 ps-5 text-muted-foreground">
          {LIMITATIONS.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li>لا يوجد تقرير لتوفر المنتجات ولا لتوقف الفرع، لأن تاريخهما غير محفوظ.</li>
        </ul>
      </section>
    </Frame>
  );
}

const stepNames: Record<Step, string> = {
  hour: "بالساعة",
  day: "باليوم",
  week: "بالأسبوع",
  month: "بالشهر",
};
function useStep(place: Place) {
  const steps = stepsFor(resolve(place.period, place.now).range);
  const wanted = place.query.get("step") as Step | null;
  const step = wanted && steps.includes(wanted) ? wanted : steps[0]!;
  const choose = steps.length > 1 && (
    <Segments
      label="تفصيل الرسم"
      value={step}
      pick={(next) => place.change({ step: next })}
      options={steps.map((value) => ({ value, name: stepNames[value] }))}
    />
  );
  return { step, choose };
}

/** Sums of counted orders by weekday or hour. */
const by = (cells: Cell[], key: "day" | "hour", n: number) =>
  cells
    .filter((c) => c[key] === n)
    .reduce((a, c) => ({ total: a.total + c.total, orders: a.orders + c.orders }), {
      total: 0,
      orders: 0,
    });

function Sales({ place }: Props) {
  const load = useServerFn(salesFn);
  const { step, choose } = useStep(place);
  const report = useReport(["sales", place.period, step], () =>
    load({ data: { period: place.period, step } }),
  );
  const d = report.data;
  const s = d?.summary.now;
  const common = d &&
    s && { step, range: d.period.range, since: s.since, place, list: "sales" as List };
  const compared = d?.series.before !== null;
  const days = d ? weekdayCounts(d.period.range, place.now).reduce((a, b) => a + b, 0) : 0;
  const hoursUsed = d
    ? new Set(d.hours.filter((c) => c.orders).map((c) => `${c.day}-${c.hour}`))
    : null;
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      since={s?.since ?? null}
      old={report.isPlaceholderData}
      exported={{ report: "sales", period: place.period }}
    >
      {!d || !s || !common ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <KpiRow label="أرقام المبيعات">
            {(["gross", "net", "orders", "average"] as const).map((m) => (
              <Kpi
                key={m}
                metric={m}
                now={s}
                before={d.summary.before}
                href={metricLink(place, m)}
              />
            ))}
          </KpiRow>
          <section className={`px-5 ${SURFACE}`}>
            <h2 className="sr-only">تفصيل المبيعات</h2>
            <dl className="grid grid-cols-1 gap-x-5 @md:grid-cols-2 @3xl:grid-cols-4">
              <Fact
                name="مبيعات المنتجات"
                value={show("money", s.products)}
                detail="مع الإضافات، ومع ما أُلغي بعد الدفع"
              />
              <Fact
                name="إيراد التوصيل"
                value={show("money", s.delivery)}
                detail={`المنتجات والتوصيل معًا ${show("money", s.products + s.delivery)}`}
              />
              <Fact
                name="أُلغيت بعد الدفع"
                value={show("money", s.reversed)}
                detail={
                  <a
                    href={behind(place, "reversed")}
                    onClick={top}
                    className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline"
                  >
                    {s.reversed_orders} طلب
                  </a>
                }
              />
              <Fact
                name="متوسط صافي اليوم"
                value={show("money", average(netSales(s), days))}
                detail={`على ${days} يوم عمل`}
              />
            </dl>
          </section>
          {choose && <div className="w-fit max-w-full">{choose}</div>}
          <BarChart
            title="حركة المبيعات"
            unit="money"
            valueName="إجمالي المبيعات"
            compared={compared}
            bars={seriesBars(d.series, (p) => p.gross, { ...common, list: "gross" })}
          />
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 @5xl:grid-cols-2">
            <BarChart
              title="عدد الطلبات"
              unit="count"
              valueName="الطلبات"
              compared={compared}
              bars={seriesBars(d.series, (p) => p.orders, common)}
            />
            <BarChart
              title="متوسط قيمة الطلب"
              unit="money"
              valueName="المتوسط"
              compared={compared}
              bars={seriesBars(d.series, (p) => average(p.orders_total, p.orders), common)}
            />
            <Breakdown
              title="حسب طريقة الاستلام"
              rows={kindRows(s, place)}
              note="من مبالغ الطلبات المحتسبة."
            />
            <Breakdown
              title="حسب طريقة الدفع"
              rows={[
                {
                  name: "إلكتروني",
                  value: s.electronic,
                  text: `${s.electronic_orders} · ${show("money", s.electronic)}`,
                  href: behind(place, "gross", { method: "electronic" }),
                },
                {
                  name: "التحصيل عند الاستلام",
                  value: s.at_pickup,
                  text: `${s.at_pickup_orders} · ${show("money", s.at_pickup)}`,
                  href: behind(place, "gross", { method: "pickup" }),
                },
              ]}
              note="من إجمالي المبيعات."
            />
            <BarChart
              title="المبيعات حسب يوم الأسبوع"
              unit="money"
              valueName="مبيعات الطلبات المحتسبة"
              bars={weekdays.map((name, day) => {
                const { total, orders } = by(d.hours, "day", day);
                return {
                  key: name,
                  label: name.replace("ال", ""),
                  name,
                  value: total,
                  detail: `${orders} طلب`,
                  href: behind(place, "sales", { weekday: day }),
                };
              })}
            />
            <BarChart
              title="المبيعات حسب الساعة"
              unit="money"
              valueName="مبيعات الطلبات المحتسبة"
              bars={Array.from({ length: 24 }, (_, hour) => {
                const { total, orders } = by(d.hours, "hour", hour);
                return {
                  key: String(hour),
                  label: hourName(hour),
                  name: `الساعة ${hourName(hour)}`,
                  value: total,
                  detail: `${orders} طلب`,
                  href: behind(place, "sales", { hour }),
                };
              })}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            {hoursUsed!.size
              ? "اضغط على أي عمود لعرض الطلبات التي خلفه."
              : "لا توجد مبيعات محتسبة في هذه الفترة."}
          </p>
        </>
      )}
    </Frame>
  );
}

// The orders behind a figure.

const methodNames = { electronic: "إلكتروني", pickup: "عند الاستلام" };
const outcomeNames: Record<Found["outcome"], string> = {
  open: "مفتوح",
  completed: "مكتمل",
  rejected: "رفضه الفرع",
  cancelled: "ألغاه العميل",
  no_show: "لم يحضر العميل",
};
const number = (text: string | null) =>
  text === null || !/^\d+$/.test(text) ? undefined : Number(text);

function readFilter(query: URLSearchParams): ListFilter {
  const get = (key: string) => query.get(key) ?? undefined;
  const filter: Record<string, string | number | undefined> = {
    kind: get("kind"),
    method: get("method"),
    reason: get("reason"),
    item: get("item"),
    weekday: number(query.get("weekday")),
    hour: number(query.get("hour")),
  };
  // Only known words reach the server. It checks them again.
  if (filter["kind"] && !(filter["kind"] in orderTypes)) delete filter["kind"];
  if (filter["method"] && !(filter["method"] in methodNames)) delete filter["method"];
  return Object.fromEntries(
    Object.entries(filter).filter(([, v]) => v !== undefined),
  ) as ListFilter;
}

function Records({ place }: Props) {
  const load = useServerFn(recordsFn);
  const asked = place.query.get("list") as List;
  const list = LISTS.includes(asked) ? asked : "arrived";
  const filter = readFilter(place.query);
  const page = number(place.query.get("page")) ?? 0;
  const report = useReport(["records", place.period, list, filter, page], () =>
    load({ data: { period: place.period, list, filter, page } }),
  );
  const d = report.data;
  const set = (more: Record<string, string | null>) => place.change({ page: null, ...more });
  const marks = (
    [
      ["weekday", filter.weekday !== undefined && weekdays[filter.weekday]],
      ["hour", filter.hour !== undefined && hourSpan(filter.hour)],
      ["reason", filter.reason && `السبب: ${filter.reason}`],
      ["item", filter.item && "منتج واحد"],
    ] as const
  ).filter(([, text]) => text);
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "orders", period: place.period, list, filter }}
    >
      <FilterBar>
        <Filter
          label="ما يُعرض"
          options={listNames}
          value={list}
          pick={(next) => set({ list: next })}
        />
        <Filter
          label="طريقة الاستلام"
          options={{ all: "كل طرق الاستلام", ...orderTypes }}
          value={filter.kind ?? "all"}
          pick={(next) => set({ kind: next === "all" ? null : next })}
        />
        <Filter
          label="طريقة الدفع"
          options={{ all: "كل طرق الدفع", ...methodNames }}
          value={filter.method ?? "all"}
          pick={(next) => set({ method: next === "all" ? null : next })}
        />
        {marks.map(([key, text]) => (
          <Button key={key} variant="secondary" onClick={() => set({ [key]: null })}>
            {text}
            <X aria-hidden />
            <span className="sr-only">إزالة</span>
          </Button>
        ))}
      </FilterBar>
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <div>
          <SectionHeader
            title={listNames[list]}
            detail={`${d.total} طلب، ${show("money", d.sum)}`}
          />
          {d.net && Object.keys(filter).length === 0 && (
            <p className="-mt-2 mb-3 tabular-nums text-muted-foreground">
              صافي المبيعات {show("money", d.net.net)} = إجمالي {show("money", d.net.gross)} ناقص{" "}
              <a
                href={behind(place, list === "gross" ? "reversed" : "gross")}
                onClick={top}
                className="font-semibold text-brand hover:underline"
              >
                أُلغي بعد الدفع {show("money", d.net.reversed)}
              </a>
            </p>
          )}
          {d.rows.length === 0 ? (
            <EmptyState icon={Inbox} title="لا توجد طلبات بهذه الشروط">
              غيّر الفترة أو الفلاتر.
            </EmptyState>
          ) : (
            <DataTable
              label={listNames[list]}
              rows={d.rows}
              rowKey={(o) => o.id}
              columns={[
                {
                  name: "الطلب",
                  cell: (o) => (
                    <a
                      href={`#order=${o.id}`}
                      onClick={top}
                      className="font-bold tabular-nums after:absolute after:inset-0"
                    >
                      <span className="sr-only">الطلب </span>
                      {o.order_no}
                    </a>
                  ),
                },
                {
                  name: "الوقت",
                  cell: (o) => <span className="tabular-nums">{moment(o.at)}</span>,
                  className: "@max-3xl:flex-1",
                },
                {
                  name: "الاستلام",
                  cell: (o) => orderTypes[o.kind],
                  className: "@max-3xl:order-2 @max-3xl:text-muted-foreground",
                },
                {
                  name: "الدفع",
                  cell: (o) => methodNames[o.method],
                  className: "@max-3xl:order-2 @max-3xl:text-muted-foreground",
                },
                ...(list === "prepared"
                  ? [
                      {
                        name: "التحضير",
                        cell: (o: Found) => show("seconds", o.prepare_s),
                        className: "@max-3xl:order-2 tabular-nums",
                        labelled: true,
                      },
                    ]
                  : []),
                {
                  name: "الحالة",
                  cell: (o) => (
                    <StatusBadge status={o.status}>{outcomeNames[o.outcome]}</StatusBadge>
                  ),
                  className: "@max-3xl:order-2",
                },
                ...(list === "lost" || list === "rejected" || list === "reversed"
                  ? [
                      {
                        name: "السبب",
                        cell: (o: Found) => o.reject_reason ?? "—",
                        className: "@max-3xl:order-2",
                      },
                    ]
                  : []),
                {
                  name: "المبلغ",
                  cell: (o) => (
                    <span className="whitespace-nowrap font-bold tabular-nums">
                      {show("money", o.total)}
                    </span>
                  ),
                },
              ]}
            />
          )}
          <Pager page={page} pages={d.pages} go={(p) => place.change({ page: p || null })} />
        </div>
      )}
    </Frame>
  );
}

// Operations.

const stages: { key: StageKey; name: string; text: string }[] = [
  {
    key: "accept",
    name: "القبول",
    text: "من وصول الطلب إلى الفرع حتى قبوله. انتظار الدفع لا يُحسب.",
  },
  { key: "prepare", name: "التحضير", text: "من القبول حتى الجاهزية. انتظار العميل لا يُحسب." },
  {
    key: "collect",
    name: "انتظار العميل",
    text: "من الجاهزية حتى استلام العميل من الفرع أو السيارة.",
  },
  { key: "handover", name: "تسليم المندوب", text: "من الجاهزية حتى استلام المندوب." },
  { key: "life", name: "عمر الطلب كاملًا", text: "من وصول الطلب إلى الفرع حتى استلامه." },
];
const dims = { hour: "الساعة", weekday: "اليوم", kind: "طريقة الاستلام" } as const;
type Dim = keyof typeof dims;
const dimName = (dim: Dim, key: string) =>
  dim === "hour"
    ? hourName(Number(key))
    : dim === "weekday"
      ? weekdays[Number(key)]!
      : orderTypes[key as keyof typeof orderTypes];

function OperationsPage({ place }: Props) {
  const load = useServerFn(operationsFn);
  const report = useReport(["operations", place.period], () =>
    load({ data: { period: place.period } }),
  );
  const [dim, setDim] = useState<Dim>("hour");
  const d = report.data;
  const s = d?.summary.now;
  const groups = (d?.report.now.groups ?? [])
    .filter((g) => g.dim === dim)
    .sort((a, b) => Number(a.key) - Number(b.key) || a.key.localeCompare(b.key));
  const lost = d?.rejections ?? [];
  const sum = (key: "orders" | "total" | "paid" | "refunded" | "owed") =>
    lost.reduce((n, r) => n + r[key], 0);
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      since={s?.since ?? null}
      old={report.isPlaceholderData}
      exported={{ report: "times", period: place.period }}
    >
      {!d || !s ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <KpiRow label="أرقام التشغيل">
            {(["completion", "rejection", "cancellation", "no_show"] as const).map((m) => (
              <Kpi
                key={m}
                metric={m}
                now={s}
                before={d.summary.before}
                href={metricLink(place, m)}
              />
            ))}
          </KpiRow>
          <section>
            <SectionHeader title="أوقات المراحل" detail={`${d.report.now.arrived} طلب وصل الفرع`}>
              <a
                href={behind(place, "prepared")}
                onClick={top}
                className="flex min-h-11 items-center font-semibold text-brand hover:underline"
              >
                سجل التحضير
              </a>
            </SectionHeader>
            <Stages now={d.report.now} before={d.report.before} limits={d.limits} />
          </section>
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">المقارنة حسب</h2>
              <Segments
                label="المقارنة حسب"
                value={dim}
                pick={setDim}
                options={(Object.keys(dims) as Dim[]).map((value) => ({
                  value,
                  name: dims[value],
                }))}
              />
            </div>
            {groups.length === 0 ? (
              <EmptyState icon={Inbox} title="لا توجد طلبات في هذه الفترة" />
            ) : (
              <DataTable
                label={`التشغيل حسب ${dims[dim]}`}
                rows={groups}
                rowKey={(g) => g.key}
                columns={[
                  {
                    name: dims[dim],
                    cell: (g) => (
                      <a
                        href={behind(place, "arrived", { [dim]: g.key })}
                        onClick={top}
                        className="font-bold after:absolute after:inset-0"
                      >
                        {dimName(dim, g.key)}
                      </a>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  { name: "المنتهية", cell: (g) => g.finished, labelled: true },
                  {
                    name: "متوسط القبول",
                    cell: (g) => show("seconds", g.accept_avg),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                  {
                    name: "متوسط التحضير",
                    cell: (g) => show("seconds", g.prepare_avg),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                  {
                    name: "90% خلال",
                    cell: (g) => show("seconds", g.prepare_p90),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                  {
                    name: "نسبة الرفض",
                    cell: (g) =>
                      g.finished < MIN_SAMPLE
                        ? `${g.rejected} من ${g.finished}`
                        : show("rate", ratio(g.rejected, g.finished)),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                ]}
              />
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              النسبة تظهر من {MIN_SAMPLE} طلبات فأكثر، وقبلها يظهر العدد.
            </p>
          </section>
          <section>
            <SectionHeader title="حسب الموظف" />
            {d.report.now.people.length === 0 ? (
              <p className="-mt-2 text-muted-foreground">
                لا يوجد سجل موظفين لطلبات هذه الفترة. التسجيل بدأ في 2 يناير 2027.
              </p>
            ) : (
              <>
                <DataTable
                  label="الأوقات حسب الموظف"
                  rows={d.report.now.people}
                  rowKey={(p) => p.actor}
                  columns={[
                    {
                      name: "الموظف",
                      cell: (p) => <bdi className="font-bold">{p.actor}</bdi>,
                      className: "@max-3xl:w-full",
                    },
                    { name: "قَبِل", cell: (p) => `${p.accept_orders} طلب`, labelled: true },
                    {
                      name: "متوسط القبول",
                      cell: (p) => show("seconds", p.accept_avg),
                      labelled: true,
                    },
                    { name: "جهّز", cell: (p) => `${p.prepare_orders} طلب`, labelled: true },
                    {
                      name: "متوسط التحضير",
                      cell: (p) => show("seconds", p.prepare_avg),
                      labelled: true,
                    },
                  ]}
                />
                <p className="mt-2 text-sm text-muted-foreground">
                  الاسم لمن ضغط الزر. التحضير عمل المطبخ كله، فلا يُقاس به موظف وحده.
                </p>
              </>
            )}
          </section>
          <section>
            <SectionHeader title="تحليل الرفض والإلغاء" detail={`${sum("orders")} طلب`}>
              <ExportMenu
                request={{ report: "rejection", period: place.period }}
                name="تصدير الرفض والإلغاء"
              />
            </SectionHeader>
            {lost.length === 0 ? (
              <p className="-mt-2 text-muted-foreground">لا يوجد رفض ولا إلغاء في هذه الفترة.</p>
            ) : (
              <>
                <dl
                  className={`mb-3 grid grid-cols-1 gap-x-5 px-5 @md:grid-cols-2 @3xl:grid-cols-4 ${SURFACE}`}
                >
                  <Fact
                    name="قيمة الطلبات"
                    value={show("money", sum("total"))}
                    detail="قيمة محتملة، وليست خسارة مؤكدة"
                  />
                  <Fact name="كان مدفوعًا" value={show("money", sum("paid"))} />
                  <Fact name="أُعيد للعملاء" value={show("money", sum("refunded"))} />
                  <Fact name="لم يُعَد بعد" value={show("money", sum("owed"))} />
                </dl>
                <DataTable
                  label="أسباب الرفض والإلغاء"
                  rows={lost}
                  rowKey={(r) => r.reason + r.outcome}
                  columns={[
                    {
                      name: "السبب",
                      cell: (r) => (
                        <a
                          href={behind(place, r.outcome, { reason: r.reason })}
                          onClick={top}
                          className="font-bold after:absolute after:inset-0"
                        >
                          {r.reason}
                        </a>
                      ),
                      className: "@max-3xl:flex-1",
                    },
                    { name: "النوع", cell: (r) => outcomeNames[r.outcome] },
                    {
                      name: "الطلبات",
                      cell: (r) => `${r.orders} (${percentName(r.orders / sum("orders"))})`,
                      className: "@max-3xl:order-2 tabular-nums",
                      labelled: true,
                    },
                    {
                      name: "القيمة",
                      cell: (r) => show("money", r.total),
                      className: "@max-3xl:order-2 tabular-nums",
                      labelled: true,
                    },
                    {
                      name: "أُعيد",
                      cell: (r) => show("money", r.refunded),
                      className: "@max-3xl:order-2 tabular-nums",
                      labelled: true,
                    },
                    {
                      name: "لم يُعَد",
                      cell: (r) => show("money", r.owed),
                      className: "@max-3xl:order-2 tabular-nums",
                      labelled: true,
                    },
                  ]}
                />
              </>
            )}
          </section>
        </>
      )}
    </Frame>
  );
}

function Stages({
  now,
  before,
  limits,
}: {
  now: OperationsReport;
  before: OperationsReport | null;
  limits: Record<Exclude<StageKey, "life">, number>;
}) {
  return (
    <DataTable
      label="أوقات المراحل"
      rows={stages}
      rowKey={(r) => r.key}
      columns={[
        {
          name: "المرحلة",
          cell: (r) => (
            <span className="flex items-center font-bold">
              {r.name}
              <Definition name={r.name} text={r.text} />
            </span>
          ),
          className: "@max-3xl:w-full",
        },
        {
          name: "المتوسط",
          cell: (r) => {
            const a = now.stages[r.key]?.average ?? null;
            return (
              <span className="inline-block align-top tabular-nums">
                <span className="font-bold">{show("seconds", a)}</span>
                {before && a !== null && (
                  <ChangeText
                    change={change(a, before.stages[r.key]?.average ?? null, "seconds", "down")}
                  />
                )}
              </span>
            );
          },
          labelled: true,
          className: "@max-3xl:w-full",
        },
        {
          name: "الوسيط",
          cell: (r) => show("seconds", now.stages[r.key]?.median ?? null),
          labelled: true,
          className: "tabular-nums",
        },
        {
          name: "90% خلال",
          cell: (r) => show("seconds", now.stages[r.key]?.p90 ?? null),
          labelled: true,
          className: "tabular-nums",
        },
        {
          name: "تجاوز الحد",
          cell: (r) =>
            r.key === "life"
              ? "لا حد له"
              : `${now.stages[r.key]?.over ?? 0} (الحد ${show("seconds", limits[r.key])})`,
          labelled: true,
          className: "@max-3xl:order-2 tabular-nums",
        },
        {
          name: "اكتمال البيانات",
          cell: (r) => {
            const x = now.stages[r.key];
            const n = x?.orders ?? 0;
            const bad = x?.invalid ?? 0;
            return n + bad === 0
              ? "لا توجد أوقات"
              : `${n} محسوب${bad ? `، ${bad} مستبعد لخطأ في الوقت` : ""}`;
          },
          className: "@max-3xl:order-2 @max-3xl:text-muted-foreground tabular-nums",
        },
      ]}
    />
  );
}

// Products.

const sorts = {
  total: "الأعلى مبيعات",
  quantity: "الأكثر كمية",
  low: "الأقل مبيعات",
  growth: "الأعلى نموًا",
};
const ROWS = 20;

function Products({ place }: Props) {
  const load = useServerFn(productsFn);
  const report = useReport(["products", place.period], () =>
    load({ data: { period: place.period } }),
  );
  const [search, setSearch] = useState("");
  const d = report.data;
  const now = d?.now;
  const sort = (place.query.get("sort") ?? "total") as keyof typeof sorts;
  const category = place.query.get("category") ?? "all";
  const page = number(place.query.get("page")) ?? 0;
  const opened = place.query.get("item");
  const sum = now?.products.reduce((n, p) => n + p.total, 0) ?? 0;
  const rows = (now?.products ?? []).map((p) => {
    const old = d!.before?.products.find((x) => x.item === p.item);
    return {
      ...p,
      share: ratio(p.total, sum),
      growth: d!.before ? change(p.total, old?.total ?? 0, "money", "up") : null,
      price: average(p.total, p.quantity),
    };
  });
  const categories = [...new Set(rows.map((p) => p.category ?? "غير موجود في القائمة الآن"))];
  const shown = rows
    .filter(
      (p) =>
        (category === "all" || (p.category ?? "غير موجود في القائمة الآن") === category) &&
        p.name.includes(search.trim()),
    )
    .sort((a, b) =>
      sort === "quantity"
        ? b.quantity - a.quantity
        : sort === "low"
          ? a.total - b.total
          : sort === "growth"
            ? (b.growth?.difference ?? 0) - (a.growth?.difference ?? 0)
            : b.total - a.total,
    );
  const at = Math.min(page, Math.max(0, Math.ceil(shown.length / ROWS) - 1));
  const nameOf = (item: string) => rows.find((p) => p.item === item)?.name ?? item;
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      old={report.isPlaceholderData}
      exported={{ report: "products", period: place.period }}
    >
      {!d || !now ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          {opened && (
            <ProductTrend
              key={opened}
              place={place}
              item={opened}
              name={nameOf(opened)}
              close={() => place.change({ item: null })}
            />
          )}
          <section>
            <SectionHeader
              title="تحليل المنتجات"
              detail={`${now.products.length} منتج، ${show("money", sum)}`}
            />
            <p className="-mt-2 mb-3 text-sm text-muted-foreground">
              {sum === now.subtotal
                ? `يساوي مجموع أصناف ${now.orders} طلب محتسب، بدون التوصيل.`
                : `مجموع الأصناف في الطلبات ${show("money", now.subtotal)}، والفرق ${show("money", now.subtotal - sum)}.`}{" "}
              سعر الإضافات داخل سعر المنتج، ولا توجد خصومات في النظام. تكلفة المنتجات غير مسجلة، فلا
              يظهر ربح.
            </p>
            <FilterBar>
              <SearchInput
                label="ابحث باسم المنتج"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (page) place.change({ page: null });
                }}
                className="min-w-52 flex-1"
              />
              <Filter
                label="التصنيف"
                options={{
                  all: "كل التصنيفات",
                  ...Object.fromEntries(categories.map((c) => [c, c])),
                }}
                value={category}
                pick={(c) => place.change({ category: c === "all" ? null : c, page: null })}
              />
              <Filter
                label="الترتيب"
                options={sorts}
                value={sort in sorts ? sort : "total"}
                pick={(s) => place.change({ sort: s, page: null })}
              />
            </FilterBar>
          </section>
          {shown.length === 0 ? (
            <EmptyState icon={Inbox} title="لا توجد منتجات بهذه الشروط" />
          ) : (
            <div>
              <DataTable
                label="المنتجات"
                rows={shown.slice(at * ROWS, (at + 1) * ROWS)}
                rowKey={(p) => p.item}
                columns={[
                  {
                    name: "المنتج",
                    cell: (p) => (
                      <a
                        href={place.link("reports/products", { item: p.item })}
                        onClick={top}
                        className="font-bold after:absolute after:inset-0"
                      >
                        {p.name}
                        {p.active === false && (
                          <span className="ms-2 text-sm font-semibold text-warning">
                            غير متوفر الآن
                          </span>
                        )}
                      </a>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  {
                    name: "التصنيف",
                    cell: (p) => p.category ?? "—",
                    className: "@max-3xl:order-2 @max-3xl:text-muted-foreground",
                  },
                  {
                    name: "الكمية",
                    cell: (p) => show("count", p.quantity),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                  {
                    name: "المبيعات",
                    cell: (p) => (
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {show("money", p.total)}
                      </span>
                    ),
                  },
                  {
                    name: "نسبة المساهمة",
                    cell: (p) => show("rate", p.share),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                  {
                    name: "النمو",
                    cell: (p) => (p.growth ? <ChangeText change={p.growth} /> : "—"),
                    className: "@max-3xl:order-2",
                  },
                  {
                    name: "متوسط السعر",
                    cell: (p) => show("money", p.price),
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                ]}
              />
              <Pager
                page={at}
                pages={Math.ceil(shown.length / ROWS)}
                go={(p) => place.change({ page: p || null })}
              />
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @4xl:grid-cols-2">
            <section className={`p-5 ${SURFACE}`}>
              <SectionHeader title="أكثر الإضافات طلبًا">
                <ExportMenu
                  request={{ report: "choices", period: place.period }}
                  name="تصدير الإضافات"
                />
              </SectionHeader>
              <Rows
                rows={now.choices.slice(0, 10).map((c) => [c.name, `${c.quantity} مرة`])}
                empty="لا توجد إضافات في طلبات هذه الفترة."
              />
            </section>
            <section className={`p-5 ${SURFACE}`}>
              <SectionHeader title="منتجات تُطلب معًا" />
              <Rows
                rows={now.pairs
                  .filter((p) => p.orders > 1)
                  .slice(0, 10)
                  .map((p) => [
                    `${nameOf(p.a)} + ${nameOf(p.b)}`,
                    `${p.orders} طلب، ${show("rate", ratio(p.orders, now.orders))}`,
                  ])}
                empty="لم يتكرر طلب منتجين معًا في هذه الفترة."
              />
            </section>
          </div>
        </>
      )}
    </Frame>
  );
}

const Rows = ({ rows, empty }: { rows: [ReactNode, ReactNode][]; empty: string }) =>
  rows.length === 0 ? (
    <p className="text-muted-foreground">{empty}</p>
  ) : (
    <dl className="divide-y">
      {rows.map(([name, value], i) => (
        <div key={i} className="flex justify-between gap-4 py-2.5">
          <dt>{name}</dt>
          <dd className="shrink-0 font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );

function ProductTrend({
  place,
  item,
  name,
  close,
}: Props & { item: string; name: string; close: () => void }) {
  const load = useServerFn(salesFn);
  const { step } = useStep(place);
  const report = useReport(["sales", place.period, step, item], () =>
    load({ data: { period: place.period, step, item } }),
  );
  const d = report.data;
  if (!d) return <Status error={report.error} retry={() => void report.refetch()} />;
  const orders = d.series.now.reduce((n, p) => n + p.orders, 0);
  return (
    <BarChart
      title={name}
      unit="money"
      valueName="مبيعات المنتج"
      compared={d.series.before !== null}
      bars={seriesBars(d.series, (p) => p.orders_total, {
        step,
        range: d.period.range,
        since: d.summary.now.since,
        place,
        list: "sales",
        more: { item },
      })}
    >
      <span className="tabular-nums text-muted-foreground">
        في {orders} طلب، {show("rate", ratio(orders, d.summary.now.orders))} من الطلبات
      </span>
      <span className="ms-auto flex gap-2">
        <Button asChild variant="outline">
          <a href={behind(place, "sales", { item })} onClick={top}>
            الطلبات
          </a>
        </Button>
        <Button variant="ghost" size="icon" aria-label="إغلاق حركة المنتج" onClick={close}>
          <X aria-hidden className="!size-5" />
        </Button>
      </span>
    </BarChart>
  );
}

// Customers.

const mask = (phone: string) => `${phone.slice(0, 3)}••••${phone.slice(-3)}`;
const afterMonths = (n: number) => (n === 1 ? "بعد شهر" : n === 2 ? "بعد شهرين" : `بعد ${n} أشهر`);
const frequencyNames = ["طلب واحد", "طلبان", "3 إلى 5", "أكثر من 5"];
const spendingNames = ["أقل من 50 ر.س", "50 إلى 99", "100 إلى 199", "200 إلى 499", "500 فأكثر"];

function Customers({ place }: Props) {
  const load = useServerFn(customerReportFn);
  const report = useReport(["customers", place.period], () =>
    load({ data: { period: place.period } }),
  );
  const d = report.data;
  const c = d?.now;
  const old = d?.before ?? null;
  const cards = c && [
    {
      name: "عملاء اشتروا",
      unit: "count" as const,
      of: (x: typeof c) => x.customers,
      text: "أرقام الجوال المختلفة التي لها طلب محتسب في الفترة.",
    },
    {
      name: "عملاء جدد",
      unit: "count" as const,
      of: (x: typeof c) => x.new,
      text: "أول شراء لهم في كل السجل كان داخل الفترة.",
    },
    {
      name: "عملاء عائدون",
      unit: "count" as const,
      of: (x: typeof c) => x.returning,
      text: metrics.returning.text,
    },
    {
      name: "معدل تكرار الشراء",
      unit: "rate" as const,
      of: (x: typeof c) => ratio(x.repeat, x.customers),
      text: "من عملاء الفترة: من له شراءان أو أكثر في كل السجل حتى نهاية الفترة.",
    },
  ];
  const months = Math.max(0, ...(c?.cohorts.flatMap((x) => Object.keys(x.kept).map(Number)) ?? []));
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      old={report.isPlaceholderData}
      exported={{ report: "customers", period: place.period }}
    >
      {!d || !c || !cards ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <ul aria-label="أرقام العملاء" className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
            {cards.map((k) => (
              <li key={k.name} className={`px-5 py-4 ${SURFACE}`}>
                <span className="flex items-center text-muted-foreground">
                  <span className="flex-1">{k.name}</span>
                  <Definition name={k.name} text={k.text} />
                </span>
                <span className="block text-figure font-bold tabular-nums">
                  {show(k.unit, k.of(c))}
                </span>
                {old && <ChangeText change={change(k.of(c), k.of(old), k.unit, "up")} />}
              </li>
            ))}
          </ul>
          <dl
            className={`grid grid-cols-1 gap-x-5 px-5 @md:grid-cols-2 @3xl:grid-cols-4 ${SURFACE}`}
          >
            <Fact name="متوسط إنفاق العميل" value={show("money", average(c.total, c.customers))} />
            <Fact
              name="الطلبات لكل عميل"
              value={
                c.customers ? (Math.round((c.orders / c.customers) * 10) / 10).toString() : "—"
              }
            />
            <Fact
              name="الأيام بين شراءين"
              value={c.gap_days ?? "—"}
              detail={c.gaps ? `من ${c.gaps} مرة عودة` : "لم يعد أحد في هذه الفترة"}
            />
            <Fact
              name="جدد اشتروا مرة ثانية"
              value={show("rate", ratio(c.second, c.new))}
              detail={`${c.second} من ${c.new} حتى الآن`}
            />
          </dl>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @4xl:grid-cols-2">
            <Breakdown
              title="عدد مرات الشراء في الفترة"
              rows={c.frequency.map((n, i) => ({
                name: frequencyNames[i]!,
                value: n,
                text: `${n} عميل`,
              }))}
            />
            <Breakdown
              title="إنفاق العميل في الفترة"
              rows={c.spending.map((n, i) => ({
                name: spendingNames[i]!,
                value: n,
                text: `${n} عميل`,
              }))}
            />
          </div>
          <section>
            <SectionHeader title="لم يعودوا منذ" detail={`من ${c.known} عميل في كل السجل`} />
            <dl className={`grid grid-cols-3 gap-x-5 px-5 ${SURFACE}`}>
              {[30, 60, 90].map((days, i) => (
                <Fact
                  key={days}
                  name={`${days} يومًا`}
                  value={c.quiet[i]}
                  detail={show("rate", ratio(c.quiet[i]!, c.known))}
                />
              ))}
            </dl>
          </section>
          <section>
            <SectionHeader title="عودة العملاء بالأشهر" />
            <p className="-mt-2 mb-3 text-muted-foreground">
              كل صف هو عملاء كان أول شراء لهم في ذلك الشهر. النسبة هي من اشترى منهم بعد ذلك بشهر أو
              أكثر. آخر 6 أشهر، أيًا كانت الفترة المختارة. آخر نسبة في كل صف للشهر الجاري، وهو لم
              يكتمل.
            </p>
            {c.cohorts.length === 0 || months === 0 ? (
              <p className="text-muted-foreground">
                السجل أقصر من شهرين، فلا يمكن قياس العودة بين الأشهر بعد.
              </p>
            ) : (
              <div
                className={`relative overflow-x-auto ${SURFACE}`}
                tabIndex={0}
                role="region"
                aria-label="عودة العملاء بالأشهر"
              >
                <table className="w-full tabular-nums">
                  <thead>
                    <tr className="border-b text-sm text-muted-foreground">
                      {[
                        "أول شراء",
                        "العملاء",
                        ...Array.from({ length: months }, (_, i) => afterMonths(i + 1)),
                      ].map((h) => (
                        <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 text-start">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {c.cohorts.map((x, row) => {
                      const size = x.kept["0"] ?? 0;
                      return (
                        <tr key={x.month}>
                          <th scope="row" className="whitespace-nowrap px-4 py-3 text-start">
                            {monthName(x.month)}
                          </th>
                          <td className="px-4 py-3">{size}</td>
                          {Array.from({ length: months }, (_, i) => (
                            <td key={i} className="px-4 py-3">
                              {/* Months that have not come yet stay empty. */}
                              {i + 1 > c.cohorts.length - 1 - row && !x.kept[i + 1] ? (
                                <span className="sr-only">لم يأتِ بعد</span>
                              ) : (
                                show("rate", ratio(x.kept[i + 1] ?? 0, size))
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {c.top.length > 0 && (
            <section>
              <SectionHeader title="الأعلى إنفاقًا في الفترة" />
              <DataTable
                label="الأعلى إنفاقًا"
                rows={c.top.slice(0, 10)}
                rowKey={(p) => p.phone}
                columns={[
                  {
                    name: "العميل",
                    cell: (p) => <span className="font-bold">{p.name}</span>,
                    className: "@max-3xl:flex-1",
                  },
                  {
                    name: "الجوال",
                    cell: (p) => (
                      <span dir="ltr" className="tabular-nums">
                        {mask(p.phone)}
                      </span>
                    ),
                    className: "@max-3xl:order-2 @max-3xl:text-muted-foreground",
                  },
                  {
                    name: "الطلبات",
                    cell: (p) => p.orders,
                    className: "@max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "إنفاق الفترة",
                    cell: (p) => (
                      <span className="font-bold tabular-nums">{show("money", p.total)}</span>
                    ),
                  },
                  {
                    name: "كل السجل",
                    cell: (p) => `${show("money", p.lifetime)} في ${p.lifetime_orders} طلب`,
                    className: "@max-3xl:order-2 tabular-nums",
                    labelled: true,
                  },
                ]}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                إنفاق مسجل فعلًا، وليس توقعًا لما سينفقه العميل.
              </p>
            </section>
          )}
        </>
      )}
    </Frame>
  );
}

// Peak hours.

function Hours({ place }: Props) {
  const load = useServerFn(hoursFn);
  const report = useReport(["hours", place.period], () => load({ data: { period: place.period } }));
  const d = report.data;
  const asked = place.query.get("metric") as HeatMetric;
  const metric = asked in heatNames ? asked : "orders";
  const perDay = place.query.get("per") === "day";
  const sums = metric === "orders" || metric === "total";
  const counts = d && weekdayCounts(d.period.range, place.now);
  const peak = d && peaks(d.cells);
  const facts = peak && [
    [
      "أكثر ساعة طلبات",
      peak.hour && hourSpan(peak.hour.hour),
      peak.hour && `${peak.hour.orders} طلب`,
    ],
    ["أكثر يوم طلبات", peak.day && weekdays[peak.day.day], peak.day && `${peak.day.orders} طلب`],
    [
      "أعلى ساعة مبيعات",
      peak.revenue && hourSpan(peak.revenue.hour),
      peak.revenue && show("money", peak.revenue.total),
    ],
    [
      "أبطأ ساعة تحضير",
      peak.slowest && hourSpan(peak.slowest.hour),
      peak.slowest && show("seconds", heatValue(peak.slowest, "prepare")),
    ],
    [
      "أعلى ساعة رفض",
      peak.rejected && hourSpan(peak.rejected.hour),
      peak.rejected && show("rate", heatValue(peak.rejected, "rejection")),
    ],
  ];
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "hours", period: place.period }}
    >
      {!d || !peak || !facts || !counts ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <section className={`p-5 ${SURFACE}`}>
            <SectionHeader title="الطلبات حسب اليوم والساعة" />
            <div className="mb-4 flex flex-wrap gap-3">
              <Filter
                label="الرقم المعروض"
                options={heatNames}
                value={metric}
                pick={(next) => place.change({ metric: next })}
              />
              {sums && (
                <Segments
                  label="طريقة الحساب"
                  value={perDay ? "day" : "all"}
                  pick={(next) => place.change({ per: next === "day" ? "day" : null })}
                  options={[
                    { value: "all", name: "المجموع" },
                    { value: "day", name: "متوسط اليوم الواحد" },
                  ]}
                />
              )}
            </div>
            <Heatmap
              title={heatNames[metric]}
              unit={heatUnits[metric]}
              cellOf={heatCell(d.cells, metric, place, perDay && sums ? counts : undefined)}
              idle={
                peak.cell
                  ? `أعلى عدد طلبات كان يوم ${weekdays[peak.cell.day]} ${hourSpan(peak.cell.hour)}.`
                  : "الطلبات قليلة، فلا يمكن تحديد ذروة بعد."
              }
            />
            <p className="mt-3 text-sm text-muted-foreground">
              يوم العمل من 6 صباحًا إلى 6 صباحًا. ساعات إغلاق الفرع غير محفوظة، فالصفر قد يعني أن
              الفرع كان مغلقًا.
            </p>
          </section>
          <section>
            <SectionHeader title="الخلاصة" />
            <dl
              className={`grid grid-cols-1 gap-x-5 px-5 @md:grid-cols-2 @4xl:grid-cols-5 ${SURFACE}`}
            >
              {facts.map(([name, value, detail]) => (
                <Fact
                  key={name}
                  name={name!}
                  value={value ?? <span className="text-base font-semibold">بيانات غير كافية</span>}
                  detail={detail ?? `يلزم ${MIN_SAMPLE} طلبات على الأقل`}
                />
              ))}
            </dl>
          </section>
        </>
      )}
    </Frame>
  );
}

// Targets.

const targetHints: Record<TargetMetric, { label: string; scale: number }> = {
  sales: { label: "المبلغ بالريال", scale: 100 },
  orders: { label: "عدد الطلبات", scale: 1 },
  average: { label: "المبلغ بالريال", scale: 100 },
  rejection: { label: "النسبة من 100", scale: 100 },
  prepare: { label: "الدقائق", scale: 60 },
};

function Targets({ place }: Props) {
  const load = useServerFn(targetsFn);
  const report = useReport(["targets"], () => load());
  const [editing, setEditing] = useState<{ metric: TargetMetric; period: TargetPeriod } | null>(
    null,
  );
  const [period, setPeriod] = useState<TargetPeriod>("month");
  const d = report.data;
  const rows = d?.rows.filter((r) => r.period === period) ?? [];
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      dated={false}
      exported={{ report: "targets", period: place.period }}
    >
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segments
              label="مدة الهدف"
              value={period}
              pick={setPeriod}
              options={(Object.entries(targetPeriodNames) as [TargetPeriod, string][]).map(
                ([value, name]) => ({ value, name }),
              )}
            />
            {rows[0] && <p className="text-muted-foreground">{rangeName(rows[0].range)}</p>}
          </div>
          <ul className={`divide-y ${SURFACE}`}>
            {rows.map((r) => {
              const unit = targetUnit(r.metric);
              const p = r.progress;
              return (
                <li key={r.metric} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <h2 className="flex-1 text-lg font-bold">{targetNames[r.metric]}</h2>
                    <Button
                      variant={p ? "ghost" : "outline"}
                      onClick={() => setEditing({ metric: r.metric, period })}
                    >
                      <Aim aria-hidden />
                      {p ? "تعديل الهدف" : "تحديد هدف"}
                      <span className="sr-only">: {targetNames[r.metric]}</span>
                    </Button>
                  </div>
                  {!p ? (
                    <p className="text-muted-foreground">
                      لا يوجد هدف. المحقق الآن {show(unit, r.actual)}.
                    </p>
                  ) : (
                    <>
                      <dl className="grid grid-cols-2 gap-x-5 @2xl:grid-cols-4">
                        <Fact name="الهدف" value={show(unit, p.goal)} />
                        <Fact
                          name="المحقق"
                          value={show(unit, p.actual)}
                          detail={
                            p.met ? "ضمن الهدف" : p.actual === null ? "لا بيانات بعد" : "لم يصل بعد"
                          }
                        />
                        {p.share !== null && (
                          <Fact name="نسبة الإنجاز" value={show("rate", p.share)} />
                        )}
                        {p.remaining !== null && (
                          <Fact
                            name="المتبقي"
                            value={show(unit, p.remaining)}
                            detail={
                              p.perDay
                                ? `${show(unit, p.perDay)} في اليوم، لمدة ${p.daysLeft} يوم مع اليوم`
                                : undefined
                            }
                          />
                        )}
                      </dl>
                      {p.share !== null && (
                        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${p.met ? "bg-success" : "bg-foreground"}`}
                            style={{ width: `${Math.min(100, p.share * 100)}%` }}
                          />
                        </div>
                      )}
                      {p.pace !== null && (
                        <p className="mt-2 text-sm text-muted-foreground">
                          تقدير لا ضمان: بالوتيرة نفسها تنتهي المدة عند {show(unit, p.pace)}.
                        </p>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <section>
            <SectionHeader title="سجل الأهداف" detail={d.history.length} />
            {d.history.length === 0 ? (
              <p className="-mt-2 text-muted-foreground">لم يُحدد أي هدف بعد.</p>
            ) : (
              <DataTable
                label="سجل الأهداف"
                rows={[...d.history].sort((a, b) => b.id - a.id).slice(0, 30)}
                rowKey={(t) => t.id}
                columns={[
                  {
                    name: "الهدف",
                    cell: (t) => (
                      <span className="font-bold">
                        {targetNames[t.metric]}، {targetPeriodNames[t.period]}
                      </span>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  {
                    name: "القيمة",
                    cell: (t) =>
                      t.value === null
                        ? "أُلغي"
                        : show(targetUnit(t.metric), targetValue(t.metric, t.value)),
                    className: "tabular-nums",
                  },
                  {
                    name: "يبدأ من",
                    cell: (t) => t.valid_from,
                    labelled: true,
                    className: "@max-3xl:order-2 tabular-nums",
                  },
                  {
                    name: "حدده",
                    cell: (t) => <bdi>{t.actor}</bdi>,
                    labelled: true,
                    className: "@max-3xl:order-2",
                  },
                ]}
              />
            )}
          </section>
          {editing && (
            <TargetForm
              {...editing}
              current={
                d.rows.find((r) => r.metric === editing.metric && r.period === editing.period)
                  ?.target ?? null
              }
              close={() => setEditing(null)}
            />
          )}
        </>
      )}
    </Frame>
  );
}

function TargetForm({
  metric,
  period,
  current,
  close,
}: {
  metric: TargetMetric;
  period: TargetPeriod;
  current: number | null;
  close: () => void;
}) {
  const { label, scale } = targetHints[metric];
  const [text, setText] = useState(current === null ? "" : String(current / scale));
  const client = useQueryClient();
  const set = useServerFn(setTargetFn);
  const save = useSaveOnce({
    mutationFn: (value: number | null) => set({ data: { metric, period, value } }),
    onSuccess: () => {
      toast.success("حُفظ الهدف.");
      close();
      return client.invalidateQueries({ queryKey: ["report"] });
    },
    onError: () => saveFailed("لم يُحفظ الهدف. حاول مرة أخرى."),
  });
  const value = Math.round(Number(text) * scale);
  const good =
    text.trim() !== "" &&
    value >= 1 &&
    value <= 1_000_000_000 &&
    (metric !== "rejection" || value <= 10_000);
  return (
    <DetailPanel
      title={`${targetNames[metric]}، ${targetPeriodNames[period]}`}
      description="يسري من بداية المدة الحالية. المدد السابقة تبقى على هدفها."
      close={close}
      onSubmit={() => good && save.mutate(value)}
      footer={(leave) => (
        <>
          <Button type="submit" loading={save.isPending} disabled={!good}>
            حفظ الهدف
          </Button>
          <Button type="button" variant="secondary" onClick={leave}>
            إلغاء
          </Button>
          {current !== null && (
            <Button
              type="button"
              variant="ghost"
              className="ms-auto text-destructive hover:text-destructive"
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
            >
              إلغاء الهدف
            </Button>
          )}
        </>
      )}
    >
      <div className="space-y-2">
        <Label htmlFor="target">{label}</Label>
        <Input
          id="target"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          dir="ltr"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
    </DetailPanel>
  );
}

const formatNames: Record<string, string> = { xlsx: "Excel", csv: "CSV", print: "طباعة أو PDF" };

function ExportLog({ place }: Props) {
  const load = useServerFn(exportedFn);
  const report = useReport(["exported"], () => load());
  const rows = report.data;
  return (
    <Frame place={place} answer={undefined} error={null} dated={false}>
      {!rows ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title="لم يُصدَّر أي تقرير بعد">
          كل ملف يُصدَّر يُسجل هنا باسم من صدّره.
        </EmptyState>
      ) : (
        <>
          <SectionHeader title="التقارير المصدرة" detail={rows.length} />
          <DataTable
            label="التقارير المصدرة"
            rows={rows}
            rowKey={(e) => e.id}
            columns={[
              {
                name: "التقرير",
                cell: (e) => (
                  <span className="font-bold">
                    {reportList[e.report as ReportKey]?.name ?? e.report}
                  </span>
                ),
                className: "@max-3xl:flex-1",
              },
              {
                name: "الفترة",
                cell: (e) => {
                  const [from = "", to = ""] = e.period.split(" ");
                  return rangeName({ from, to });
                },
                className: "@max-3xl:order-2",
              },
              { name: "النوع", cell: (e) => formatNames[e.format] ?? e.format },
              {
                name: "السطور",
                cell: (e) => show("count", e.row_count),
                labelled: true,
                className: "@max-3xl:order-2 tabular-nums",
              },
              {
                name: "صدّره",
                cell: (e) => <bdi>{e.actor}</bdi>,
                labelled: true,
                className: "@max-3xl:order-2",
              },
              {
                name: "الوقت",
                cell: (e) => moment(e.created_at),
                className: "@max-3xl:order-2 tabular-nums",
              },
            ]}
          />
          <p className="text-sm text-muted-foreground">
            نحفظ سجل التصدير فقط، لا الملف نفسه. لتحميل التقرير مرة أخرى افتح مركز التقارير.
          </p>
        </>
      )}
    </Frame>
  );
}
