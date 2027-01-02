// «المدفوعات»: what was taken, what Moyasar says about it, and closing the day. Reading only, except a refund retry.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CircleAlert,
  CircleCheck,
  Inbox,
  Info,
  RefreshCw,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Filter } from "@/components/admin";
import { RetryRefund } from "@/components/order-page";
import { behind } from "@/components/overview";
import {
  Chips,
  ConfirmationDialog,
  DataTable,
  DetailPanel,
  EmptyState,
  FilterBar,
  SearchInput,
  SectionHeader,
  Status,
  SURFACE,
} from "@/components/panel";
import {
  ChangeText,
  Definition,
  ExportMenu,
  Fact,
  Frame,
  moment,
  Pager,
  Tabs,
  useReport,
} from "@/components/report-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { saveFailed, useMedia, useUnsavedWarning, useSaveOnce } from "@/hooks/use-panel";
import { top, usePlace, type Place } from "@/hooks/use-place";
import { addDays, businessDate, dateName, dateText, type Period } from "@/lib/period";
import {
  CASE_STATES,
  caseNames,
  change,
  financeDefinitions,
  financeFigures,
  matchNames,
  matchReasons,
  netSales,
  severity,
  severityNames,
  show,
  type Case,
  type CaseState,
  type FinanceKey,
  type Found,
  type ListFilter,
  type Match,
  type MatchKind,
  type Severity,
} from "@/lib/reports";
import {
  casesFn,
  closeDayFn,
  closingFn,
  continueSyncFn,
  financeFn,
  matchesFn,
  paymentFn,
  recordsFn,
  reopenDayFn,
  reviewCaseFn,
  settlementsFn,
  startSyncFn,
} from "@/lib/reports.functions";

const tabs = [
  { value: "", name: "الملخص المالي" },
  { value: "list", name: "العمليات المالية" },
  { value: "refunds", name: "الاستردادات" },
  { value: "match", name: "مطابقة المدفوعات" },
  { value: "cases", name: "الفروقات المالية" },
  { value: "settlements", name: "التسويات" },
  { value: "closing", name: "الإغلاق اليومي" },
];

export function Payments() {
  const place = usePlace("payments");
  const Page =
    {
      list: Transactions,
      refunds: Refunds,
      match: Matching,
      cases: Cases,
      settlements: Settlements,
      closing: ClosingPage,
    }[place.tab] ?? Summary;
  return (
    <div className="space-y-5">
      <Tabs label="المدفوعات" page="payments" place={place} tabs={tabs} />
      <Page place={place} />
    </div>
  );
}
type Props = { place: Place };

const money = (value: number | null) => show("money", value);
const Money = ({ value }: { value: number | null }) => (
  <span className="whitespace-nowrap font-bold tabular-nums">{money(value)}</span>
);
const linkLook = "inline-flex min-h-11 items-center font-semibold text-brand hover:underline";

// The summary.

function Summary({ place }: Props) {
  const load = useServerFn(financeFn);
  const report = useReport(["finance", place.period], () =>
    load({ data: { period: place.period } }),
  );
  const d = report.data;
  const to: Partial<Record<FinanceKey, string>> = {
    collected: behind(place, "gross"),
    electronic: place.link("payments/list", { method: "electronic" }),
    at_pickup: place.link("payments/list", { method: "pickup" }),
    owed: behind(place, "owed"),
    refunded: place.link("payments/refunds", { refund: "completed" }),
    pending: place.link("payments/refunds", { refund: "pending" }),
    failed: place.link("payments/refunds", { refund: "failed" }),
    fee: place.link("payments/list", { method: "electronic" }),
    expected: place.link("payments/settlements"),
    settled: place.link("payments/settlements"),
    differences: place.link("payments/cases"),
  };
  const groups: { name: string; keys: FinanceKey[] }[] = [
    { name: "ما حُصّل", keys: ["collected", "electronic", "at_pickup", "owed"] },
    { name: "ما أُعيد", keys: ["refunded", "pending", "failed"] },
    { name: "عند ميسر", keys: ["fee", "net", "expected", "settled", "differences"] },
  ];
  const figures = d && financeFigures(d.summary.now, d.money.now, d.period.span, d.period.running);
  const old =
    d?.summary.before &&
    d.money.before &&
    d.period.before &&
    financeFigures(d.summary.before, d.money.before, d.period.before.span, false);
  // Money that is open now has no «before».
  const alive: FinanceKey[] = ["owed", "pending", "failed", "differences", "expected"];
  const bad: FinanceKey[] = ["refunded", "fee"];
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      since={d?.summary.now.since ?? null}
      old={report.isPlaceholderData}
      exported={{ report: "payments", period: place.period }}
    >
      {!d || !figures ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.name}>
              <SectionHeader title={g.name} />
              <ul
                className={`-mt-1 grid overflow-hidden ${SURFACE} gap-px bg-border @xl:grid-cols-2 ${g.keys.length === 4 ? "@4xl:grid-cols-4" : "@4xl:grid-cols-3"}`}
              >
                {g.keys.map((key) => {
                  const f = figures.find((x) => x.key === key)!;
                  const [name, text] = financeDefinitions[key];
                  const before = old && !alive.includes(key) && old.find((x) => x.key === key)!;
                  return (
                    <li key={key} className="relative bg-card px-5 py-4">
                      <span className="flex items-center text-muted-foreground">
                        <span className="flex-1">{name}</span>
                        <Definition name={name} text={text} />
                      </span>
                      {f.value === null ? (
                        <>
                          <span className="block text-lg font-bold">البيانات غير متوفرة</span>
                          <span className="block text-sm text-muted-foreground">{f.reason}</span>
                        </>
                      ) : (
                        <>
                          {to[key] ? (
                            <a
                              href={to[key]}
                              onClick={top}
                              className="whitespace-nowrap text-2xl font-bold tabular-nums after:absolute after:inset-0"
                            >
                              <span className="sr-only">{name}: </span>
                              {money(f.value)}
                            </a>
                          ) : (
                            <span className="whitespace-nowrap text-2xl font-bold tabular-nums">
                              {money(f.value)}
                            </span>
                          )}
                          {f.estimate && (
                            <span className="ms-2 text-sm font-semibold text-muted-foreground">
                              تقدير
                            </span>
                          )}
                          {f.upTo && (
                            <span className="block text-sm text-muted-foreground">
                              حتى {moment(f.upTo)}
                            </span>
                          )}
                          {before && (
                            <ChangeText
                              change={change(
                                f.value,
                                before.value,
                                "money",
                                bad.includes(key) ? "down" : "up",
                              )}
                            />
                          )}
                        </>
                      )}
                    </li>
                  );
                })}
                {/* The last row has no hole in it. */}
                {g.keys.length % 2 === 1 && (
                  <li
                    aria-hidden
                    className={`hidden bg-card @xl:block ${g.keys.length === 3 ? "@4xl:hidden" : ""}`}
                  />
                )}
              </ul>
            </section>
          ))}
          <p className="text-muted-foreground">
            صافي المبيعات في الفترة نفسها {money(netSales(d.summary.now))}. المبيعات ليست تحويلًا
            بنكيًا: ما يصل إلى الحساب يظهر في التسويات الفعلية.
          </p>
        </>
      )}
    </Frame>
  );
}

// Transactions.

const methods = { electronic: "إلكتروني", pickup: "عند الاستلام" };
const refundNames = {
  none: "بلا استرداد",
  completed: "استرداد مكتمل",
  pending: "استرداد معلق",
  failed: "استرداد متعثر",
};
const checks = { ok: "مطابق", open: "فيه فرق مفتوح", unknown: "لم يُقارن بعد" };
const pick = <T extends object>(value: string | null, known: T) =>
  value && value in known ? (value as keyof T & string) : undefined;
const number = (text: string | null) =>
  text !== null && /^\d{1,9}$/.test(text) ? Number(text) : undefined;

const refundState = (o: Found) =>
  o.refund_state ? refundNames[o.refund_state] : o.method === "pickup" ? "حُصّل" : "مدفوع";
const matchState = (o: Found) =>
  o.method === "pickup"
    ? "لا تنطبق"
    : o.difference
      ? matchNames[o.difference]
      : o.known
        ? matchNames.MATCHED
        : "لم تُقارن";
const settleState = (o: Found) =>
  o.method === "pickup"
    ? "لا تنطبق"
    : o.settlement_id
      ? "دخلت تسوية"
      : o.known
        ? "لم تُسوَّ بعد"
        : "غير معروفة";

const Look = ({ tone, children }: { tone: Severity | "good"; children: ReactNode }) => {
  const [Icon, look] = (
    {
      good: [CircleCheck, "text-success"],
      info: [Info, "text-muted-foreground"],
      warning: [TriangleAlert, "text-warning"],
      critical: [CircleAlert, "text-destructive"],
    } satisfies Record<string, [LucideIcon, string]>
  )[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${look}`}>
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </span>
  );
};
const matchTone = (o: Found) =>
  o.difference ? severity(o.difference) : o.known ? "good" : ("info" as const);

function Transactions({ place }: Props) {
  const load = useServerFn(recordsFn);
  const q = place.query;
  const method = pick(q.get("method"), methods);
  const refund = pick(q.get("refund"), refundNames);
  const check = pick(q.get("check"), checks);
  const min = number(q.get("min"));
  const max = number(q.get("max"));
  const page = number(q.get("page")) ?? 0;
  // A reference or a phone number stays out of the address.
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<Found | null>(null);
  const filter: ListFilter = {
    ...(method && { method }),
    ...(refund && { refund }),
    ...(check && { check }),
    ...(min !== undefined && { min }),
    ...(max !== undefined && { max }),
    ...(search && { search }),
  };
  const report = useReport(["records", place.period, "gross", filter, page], () =>
    load({ data: { period: place.period, list: "gross", filter, page } }),
  );
  const d = report.data;
  const set = (more: Record<string, string | number | null>) =>
    place.change({ page: null, ...more });
  const all = (value: string) => (value === "all" ? null : value);
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "payments", period: place.period, filter }}
    >
      <FilterBar>
        <form
          role="search"
          className="flex w-full gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(String(new FormData(event.currentTarget).get("search")).trim());
            if (page) set({});
          }}
        >
          <SearchInput
            name="search"
            maxLength={100}
            label="رقم الطلب أو مرجع الدفع كاملًا"
            defaultValue={search}
            className="min-w-0 flex-1"
            onChange={(e) => e.target.value || setSearch("")}
          />
          <Button type="submit" variant="secondary">
            بحث
          </Button>
        </form>
        <Filter
          label="طريقة الدفع"
          options={{ all: "كل طرق الدفع", ...methods }}
          value={method ?? "all"}
          pick={(v) => set({ method: all(v) })}
        />
        <Filter
          label="حالة الدفع والاسترداد"
          options={{ all: "كل الحالات", ...refundNames }}
          value={refund ?? "all"}
          pick={(v) => set({ refund: all(v) })}
        />
        <Filter
          label="المطابقة"
          options={{ all: "كل حالات المطابقة", ...checks }}
          value={check ?? "all"}
          pick={(v) => set({ check: all(v) })}
        />
        <AmountRange key={`${min}-${max}`} min={min} max={max} set={set} />
      </FilterBar>
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <div>
          <SectionHeader title="العمليات المالية" detail={`${d.total} عملية، ${money(d.sum)}`} />
          {d.rows.length === 0 ? (
            <EmptyState icon={Inbox} title="لا توجد عمليات بهذه الشروط">
              {search ? "البحث داخل الفترة المختارة فقط." : "غيّر الفترة أو الفلاتر."}
            </EmptyState>
          ) : (
            <DataTable
              label="العمليات المالية"
              rows={d.rows}
              rowKey={(o) => o.id}
              columns={[
                {
                  name: "الطلب",
                  cell: (o) => (
                    <button
                      type="button"
                      onClick={() => setOpened(o)}
                      className="min-h-11 cursor-pointer font-bold tabular-nums after:absolute after:inset-0"
                    >
                      <span className="sr-only">تفاصيل عملية الطلب </span>
                      {o.order_no}
                    </button>
                  ),
                },
                {
                  name: "المرجع",
                  cell: (o) =>
                    o.method === "pickup" ? (
                      "—"
                    ) : (
                      <bdi dir="ltr" title={o.payment_id} className="tabular-nums">
                        {o.payment_id.slice(0, 8)}…
                      </bdi>
                    ),
                  className: "@max-3xl:order-2 @max-3xl:text-muted-foreground",
                },
                {
                  name: "يوم العمل والوقت",
                  cell: (o) => <span className="tabular-nums">{moment(o.at)}</span>,
                  className: "@max-3xl:flex-1",
                },
                {
                  name: "الطريقة",
                  cell: (o) => methods[o.method],
                  className: "@max-3xl:order-2",
                },
                { name: "المبلغ", cell: (o) => <Money value={o.total} /> },
                {
                  name: "المسترد",
                  cell: (o) => money(o.refund_state === "completed" ? o.total : 0),
                  className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "الرسوم",
                  cell: (o) =>
                    o.method === "pickup" ? "—" : o.fee === null ? "غير متوفرة" : money(o.fee),
                  className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "الحالة",
                  cell: (o) => refundState(o),
                  className: "@max-3xl:order-2",
                },
                {
                  name: "التسوية",
                  cell: (o) => settleState(o),
                  className: "@max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "المطابقة",
                  cell: (o) =>
                    o.method === "pickup" ? (
                      "لا تنطبق"
                    ) : (
                      <Look tone={matchTone(o)}>{matchState(o)}</Look>
                    ),
                  className: "@max-3xl:order-2",
                  labelled: true,
                },
              ]}
            />
          )}
          <Pager page={page} pages={d.pages} go={(p) => place.change({ page: p || null })} />
        </div>
      )}
      {opened && <PaymentPanel order={opened} place={place} close={() => setOpened(null)} />}
    </Frame>
  );
}

function AmountRange({
  min,
  max,
  set,
}: {
  min: number | undefined;
  max: number | undefined;
  set: (more: Record<string, number | null>) => void;
}) {
  const box = (name: string, label: string, value: number | undefined) => (
    <Input
      name={name}
      aria-label={label}
      placeholder={label}
      type="number"
      inputMode="decimal"
      min={0}
      step="0.01"
      defaultValue={value === undefined ? "" : value / 100}
      className="w-32"
    />
  );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => {
          const text = String(form.get(name)).trim();
          return text === "" ? null : Math.round(Number(text) * 100);
        };
        set({ min: read("min"), max: read("max") });
      }}
    >
      {box("min", "من مبلغ", min)}
      {box("max", "إلى مبلغ", max)}
      <Button type="submit" variant="secondary">
        تطبيق المبلغ
      </Button>
    </form>
  );
}

const Line = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4 py-2.5">
    <dt className="shrink-0 text-muted-foreground">{name}</dt>
    <dd className="min-w-0 wrap-anywhere text-end font-semibold tabular-nums">{children}</dd>
  </div>
);
const Ref = ({ children }: { children: string }) => (
  <bdi dir="ltr" className="select-all text-sm">
    {children}
  </bdi>
);
const eventNames: Record<string, string> = {
  created: "أُنشئ الطلب",
  paid: "تأكد الدفع",
  accepted: "قُبل الطلب",
  ready: "جاهز",
  collected: "استُلم",
  rejected: "رُفض الطلب",
  refunded: "اكتمل الاسترداد",
  refund_failed: "فشلت محاولة الاسترداد",
};
const providerNames: Record<string, string> = {
  paid: "مدفوعة",
  captured: "محصلة",
  refunded: "مستردة",
  failed: "فاشلة",
  voided: "ملغاة",
  authorized: "محجوزة",
  initiated: "لم تكتمل",
};

/** One payment: our side, Moyasar's side, and what happened when. */
function PaymentPanel({ order: o, place, close }: Props & { order: Found; close: () => void }) {
  const load = useServerFn(paymentFn);
  const wide = useMedia("(min-width: 40rem)");
  const card = o.method === "electronic";
  const report = useReport(["payment", card ? o.payment_id : o.id], () =>
    card
      ? load({ data: { id: o.payment_id } })
      : Promise.resolve({ payment: null, lines: [], events: [] }),
  );
  const d = report.data;
  const p = d?.payment;
  const timeline = [
    {
      text: card ? "تأكد الدفع في النظام" : "حُصّل المبلغ في الفرع",
      at: o.at,
      by: null as string | null,
    },
    ...(p ? [{ text: "أُنشئت العملية عند ميسر", at: p.created_at, by: null }] : []),
    ...(d?.events ?? []).map((e) => ({
      text: eventNames[e.event] ?? e.event,
      at: e.at,
      by: e.actor,
    })),
    ...(d?.lines ?? []).map((l) => ({ text: "دخلت تسوية", at: l.settled_at, by: null })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent
        dir="rtl"
        side={wide ? "left" : "bottom"}
        className="flex max-h-dvh flex-col overflow-y-auto"
      >
        <SheetHeader className="pe-10">
          <SheetTitle>عملية الطلب {o.order_no}</SheetTitle>
          <SheetDescription className="text-base">
            {methods[o.method]}، {moment(o.at)}
          </SheetDescription>
        </SheetHeader>
        <dl className="divide-y">
          <Line name="المبلغ">{money(o.total)}</Line>
          <Line name="الحالة">{refundState(o)}</Line>
          {o.refund_state && (
            <>
              <Line name="سبب الاسترداد">{o.reject_reason ?? "بدون سبب"}</Line>
              <Line name="محاولات الاسترداد المسجلة">{o.attempts ?? 0}</Line>
            </>
          )}
          {card && <Line name="مرجع الدفع">{<Ref>{o.payment_id}</Ref>}</Line>}
          {card && (
            <Line name="المطابقة">
              <Look tone={matchTone(o)}>{matchState(o)}</Look>
            </Line>
          )}
          <Line name="العميل">
            {o.customer_name}،{" "}
            <bdi dir="ltr">
              {o.customer_phone.slice(0, 3)}••••{o.customer_phone.slice(-3)}
            </bdi>
          </Line>
        </dl>
        <Button asChild variant="outline">
          <a href={`#order=${o.id}`} onClick={top}>
            فتح الطلب
          </a>
        </Button>
        {!d ? (
          <Status error={report.error} retry={() => void report.refetch()} />
        ) : (
          <>
            {card && (
              <section>
                <h3 className="text-lg font-bold">عند ميسر</h3>
                {!p ? (
                  <p className="text-muted-foreground">
                    البيانات غير متوفرة. اقرأ بيانات ميسر من{" "}
                    <a
                      href={place.link("payments/match")}
                      onClick={top}
                      className="font-semibold text-brand underline"
                    >
                      مطابقة المدفوعات
                    </a>
                    .
                  </p>
                ) : (
                  <dl className="divide-y">
                    <Line name="الحالة">{providerNames[p.status] ?? p.status}</Line>
                    <Line name="المبلغ">{money(p.amount)}</Line>
                    <Line name="المسترد">{money(p.refunded)}</Line>
                    {p.refunded_at && <Line name="وقت الاسترداد">{moment(p.refunded_at)}</Line>}
                    <Line name={o.fee_final ? "الرسوم النهائية" : "الرسوم المقدرة"}>
                      {o.fee === null ? "غير متوفرة" : money(o.fee)}
                    </Line>
                    {p.method && <Line name="الوسيلة">{p.method}</Line>}
                    <Line name="آخر قراءة">{moment(p.synced_at)}</Line>
                  </dl>
                )}
              </section>
            )}
            {d.lines.length > 0 && (
              <section>
                <h3 className="text-lg font-bold">التسوية</h3>
                {d.lines.map((l, i) => (
                  <dl key={i} className="divide-y">
                    <Line name="مرجع التسوية">{<Ref>{l.settlement_id}</Ref>}</Line>
                    <Line name="الصافي في التسوية">{money(l.amount)}</Line>
                    <Line name="الوقت">{moment(l.settled_at)}</Line>
                  </dl>
                ))}
              </section>
            )}
            <section>
              <h3 className="text-lg font-bold">ماذا حدث</h3>
              <ol className="mt-1 divide-y">
                {timeline.map((t, i) => (
                  <li key={i} className="py-2.5">
                    <p className="font-semibold">{t.text}</p>
                    <p className="text-sm tabular-nums text-muted-foreground">
                      {moment(t.at)}
                      {t.by && (
                        <>
                          ، <bdi>{t.by}</bdi>
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// Refunds.

const refundViews = {
  completed: "مكتملة",
  pending: "معلقة",
  failed: "متعثرة",
  review: "تحتاج مراجعة مالية",
};

function Refunds({ place }: Props) {
  const load = useServerFn(recordsFn);
  const view = pick(place.query.get("refund"), refundViews) ?? "completed";
  const page = number(place.query.get("page")) ?? 0;
  const [opened, setOpened] = useState<Found | null>(null);
  const filter: ListFilter = view === "review" ? { check: "open" } : { refund: view };
  const report = useReport(["records", place.period, "refunds", filter, page], () =>
    load({ data: { period: place.period, list: "refunds", filter, page } }),
  );
  const d = report.data;
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "refunds", period: place.period, filter }}
    >
      <Chips
        label="حالة الاسترداد"
        value={view}
        pick={(refund) => place.change({ refund, page: null })}
        options={(Object.entries(refundViews) as [keyof typeof refundViews, string][]).map(
          ([value, name]) => ({ value, name }),
        )}
      />
      <p className="text-sm text-muted-foreground">
        {view === "completed"
          ? "استردادات اكتملت داخل الفترة. طلب الدفع عند الاستلام الذي أُلغي قبل الدفع ليس استردادًا."
          : "كل ما لم يُغلق حتى نهاية الفترة، مهما كان قديمًا."}
      </p>
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <div>
          <SectionHeader title="الاستردادات" detail={`${d.total} طلب، ${money(d.sum)}`} />
          {d.rows.length === 0 ? (
            <EmptyState icon={CircleCheck} title="لا يوجد شيء هنا في هذه الفترة" />
          ) : (
            <DataTable
              label="الاستردادات"
              rows={d.rows}
              rowKey={(o) => o.id}
              columns={[
                {
                  name: "الطلب",
                  cell: (o) => (
                    <a
                      href={`#order=${o.id}`}
                      onClick={top}
                      className="inline-flex min-h-11 items-center font-bold tabular-nums"
                    >
                      {o.order_no}
                    </a>
                  ),
                },
                {
                  name: "السبب",
                  cell: (o) => o.reject_reason ?? "بدون سبب",
                  className: "@max-3xl:flex-1",
                },
                { name: "المدفوع", cell: (o) => <Money value={o.total} />, labelled: true },
                {
                  name: "المسترد",
                  cell: (o) => money(o.refund_state === "completed" ? o.total : 0),
                  className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "رُفض",
                  cell: (o) => moment(o.closed_at!),
                  className: "tabular-nums @max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "اكتمل",
                  cell: (o) => (o.refunded_at ? moment(o.refunded_at) : "لم يكتمل"),
                  className: "tabular-nums @max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "المرجع",
                  cell: (o) => (
                    <button
                      type="button"
                      onClick={() => setOpened(o)}
                      className="min-h-11 cursor-pointer font-semibold text-brand hover:underline"
                    >
                      <bdi dir="ltr" className="tabular-nums">
                        {o.payment_id.slice(0, 8)}…
                      </bdi>
                      <span className="sr-only">: تفاصيل العملية</span>
                    </button>
                  ),
                  className: "@max-3xl:order-2",
                },
                {
                  name: "عند ميسر",
                  cell: (o) =>
                    !o.known
                      ? "لم تُقرأ"
                      : o.refunded
                        ? `أعاد ${money(o.refunded)}`
                        : "لم يُعِد شيئًا",
                  className: "@max-3xl:order-2",
                  labelled: true,
                },
                {
                  name: "المحاولات",
                  cell: (o) => (
                    <>
                      {o.attempts ? o.attempts : "غير مسجلة"}
                      {o.refund_by && (
                        <>
                          ، <bdi>{o.refund_by}</bdi>
                        </>
                      )}
                    </>
                  ),
                  className: "@max-3xl:order-2 wrap-anywhere",
                  labelled: true,
                },
                ...(view === "completed"
                  ? []
                  : [
                      {
                        name: "الإجراء",
                        cell: (o: Found) =>
                          o.refund_state === "completed" ? (
                            <a
                              href={place.link("payments/cases")}
                              onClick={top}
                              className={linkLook}
                            >
                              افتح الفرق
                            </a>
                          ) : (
                            <RetryAfterAsking order={o} />
                          ),
                        className: "@max-3xl:order-2 @max-3xl:w-full",
                      },
                    ]),
              ]}
            />
          )}
          <Pager page={page} pages={d.pages} go={(p) => place.change({ page: p || null })} />
          <p className="mt-3 text-sm text-muted-foreground">
            ميسر يسجل الاسترداد على عملية الدفع نفسها، فلا يوجد له مرجع منفصل. لا تُعاد المحاولة
            تلقائيًا.
          </p>
        </div>
      )}
      {opened && <PaymentPanel order={opened} place={place} close={() => setOpened(null)} />}
    </Frame>
  );
}

/** Real money, so it asks once. The server asks Moyasar first, and never returns the same money twice. */
function RetryAfterAsking({ order }: { order: Found }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setAsking(true)}>
        إعادة المحاولة
        <span className="sr-only">: استرداد الطلب {order.order_no}</span>
      </Button>
      <ConfirmationDialog
        open={asking}
        setOpen={setAsking}
        title={`إعادة ${money(order.total)} للعميل؟`}
        description={`يُعاد مبلغ الطلب ${order.order_no} كاملًا إلى وسيلة الدفع نفسها. لا يمكن التراجع.`}
        more={<RetryRefund id={order.id} done={() => setAsking(false)} />}
      />
    </>
  );
}

// Matching with Moyasar.

function useSync(period: Period) {
  const start = useServerFn(startSyncFn);
  const next = useServerFn(continueSyncFn);
  const client = useQueryClient();
  const [step, setStep] = useState("");
  const run = useMutation({
    mutationFn: async () => {
      setStep("يقرأ المدفوعات");
      const { id } = await start({ data: { period } });
      // Each answer is a short piece of the work. The limit only stops a reading that gets nowhere.
      for (let i = 0; i < 400; i++) {
        const piece = await next({ data: { id } });
        if (piece.done) return piece.found;
        setStep(
          piece.stage === "payments" ? `يقرأ المدفوعات، صفحة ${piece.page}` : "يقرأ التسويات",
        );
      }
      throw new Error("too_long");
    },
    onSuccess: (found) =>
      toast.success(
        found ? `اكتملت القراءة. فروقات جديدة: ${found}` : "اكتملت القراءة. لا فروقات جديدة.",
      ),
    onError: (error) =>
      saveFailed(
        error.message === "not_configured"
          ? "مفتاح ميسر غير مضاف."
          : "لم تكتمل قراءة ميسر. ما قُرئ محفوظ، حاول مرة أخرى.",
      ),
    onSettled: () => client.invalidateQueries({ queryKey: ["report"] }),
  });
  return { run, step };
}

function SyncBar({
  period,
  sync,
  configured,
}: {
  period: Period;
  sync: { finished_at: string; settlements_ok: boolean | null } | null;
  configured: boolean;
}) {
  const { run, step } = useSync(period);
  return (
    <section className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 ${SURFACE}`}>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-bold">بيانات ميسر</h2>
        <p role="status" className="text-muted-foreground">
          {run.isPending
            ? step
            : !configured
              ? "مفتاح ميسر غير مضاف، فلا يمكن قراءة المدفوعات."
              : sync
                ? `آخر قراءة ${moment(sync.finished_at)}.`
                : "لم تُقرأ بعد."}
          {!run.isPending && sync?.settlements_ok === false && " التسويات غير متاحة لهذا المفتاح."}
        </p>
      </div>
      <Button onClick={() => run.mutate()} loading={run.isPending} disabled={!configured}>
        <RefreshCw aria-hidden />
        قراءة بيانات ميسر
      </Button>
    </section>
  );
}

function Matching({ place }: Props) {
  const load = useServerFn(matchesFn);
  const kind = pick(place.query.get("kind"), matchNames) ?? null;
  const page = number(place.query.get("page")) ?? 0;
  const report = useReport(["matches", place.period, kind, page], () =>
    load({ data: { period: place.period, kind, page } }),
  );
  const d = report.data;
  const counts = d?.counts ?? {};
  const all = Object.values(counts).reduce((n, c) => n + c.orders, 0);
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "match", period: place.period }}
    >
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <SyncBar period={place.period} sync={d.sync} configured={d.configured} />
          <p className="text-sm text-muted-foreground">
            المقارنة بمرجع الدفع فقط وبالهللة، لا بالاسم ولا بالمبلغ المتشابه. القراءة لا تغيّر
            شيئًا عند ميسر ولا في الطلبات. في الطلب المرفوض المبلغان هما ما يجب رده وما رُدّ فعلًا.
          </p>
          <Chips
            label="نتيجة المطابقة"
            value={kind ?? "all"}
            pick={(next) => place.change({ kind: next === "all" ? null : next, page: null })}
            options={[
              { value: "all" as const, name: "الكل", count: all },
              ...(Object.keys(matchNames) as MatchKind[])
                .filter((k) => counts[k])
                .map((k) => ({ value: k, name: matchNames[k], count: counts[k]!.orders })),
            ]}
          />
          {d.rows.length === 0 ? (
            <EmptyState icon={Inbox} title="لا توجد مدفوعات إلكترونية في هذه الفترة" />
          ) : (
            <div>
              <DataTable
                label="مطابقة المدفوعات"
                rows={d.rows}
                rowKey={(m) => `${m.kind}-${m.reference}-${m.order_id}`}
                columns={[
                  {
                    name: "النتيجة",
                    cell: (m) => (
                      <Look tone={m.kind === "MATCHED" ? "good" : severity(m.kind)}>
                        {matchNames[m.kind]}
                      </Look>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  { name: "الطلب", cell: (m) => <OrderLink of={m} /> },
                  {
                    name: "المرجع",
                    cell: (m) => <Ref>{m.reference}</Ref>,
                    className: "@max-3xl:order-2 @max-3xl:w-full @3xl:max-w-48 wrap-anywhere",
                  },
                  {
                    name: "الوقت",
                    cell: (m) => moment(m.at),
                    className: "tabular-nums @max-3xl:order-2",
                  },
                  {
                    name: "المتوقع",
                    cell: (m) => money(m.expected),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "عند ميسر",
                    cell: (m) => money(m.actual),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "الفرق",
                    cell: (m) => (
                      <Money
                        value={
                          m.actual === null || m.expected === null ? null : m.actual - m.expected
                        }
                      />
                    ),
                    className: "@max-3xl:order-2",
                    labelled: true,
                  },
                ]}
              />
              <Pager page={page} pages={d.pages} go={(p) => place.change({ page: p || null })} />
            </div>
          )}
        </>
      )}
    </Frame>
  );
}

const OrderLink = ({ of: m }: { of: Pick<Match, "order_id" | "order_no"> }) =>
  m.order_id ? (
    <a
      href={`#order=${m.order_id}`}
      onClick={top}
      className="inline-flex min-h-11 items-center font-bold tabular-nums"
    >
      <span className="sr-only">الطلب </span>
      {m.order_no}
    </a>
  ) : (
    <span className="text-muted-foreground">بلا طلب</span>
  );

// Differences.

function Cases({ place }: Props) {
  const load = useServerFn(casesFn);
  const status = pick(place.query.get("status"), caseNames) ?? null;
  const page = number(place.query.get("page")) ?? 0;
  const [opened, setOpened] = useState<number | null>(null);
  const report = useReport(["cases", status, page], () => load({ data: { status, page } }));
  const d = report.data;
  const one = d?.rows.find((c) => c.id === opened);
  const all = Object.values(d?.counts ?? {}).reduce((a, b) => a + b, 0);
  return (
    <Frame
      place={place}
      answer={d && { test: d.test, asOf: new Date(report.dataUpdatedAt).toISOString() }}
      error={report.error}
      dated={false}
      old={report.isPlaceholderData}
      exported={{ report: "match", period: place.period }}
    >
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <Chips
            label="حالة المراجعة"
            value={status ?? "all"}
            pick={(next) => place.change({ status: next === "all" ? null : next, page: null })}
            options={[
              { value: "all" as const, name: "الكل", count: all },
              ...CASE_STATES.map((s) => ({
                value: s,
                name: caseNames[s],
                count: d.counts[s] ?? 0,
              })),
            ]}
          />
          {d.rows.length === 0 ? (
            <EmptyState icon={CircleCheck} title="لا توجد فروقات مالية هنا">
              الفروقات تُكتشف عند قراءة بيانات ميسر من صفحة المطابقة.
            </EmptyState>
          ) : (
            <div>
              <DataTable
                label="الفروقات المالية"
                rows={d.rows}
                rowKey={(c) => c.id}
                columns={[
                  {
                    name: "الفرق",
                    cell: (c) => (
                      <button
                        type="button"
                        onClick={() => setOpened(c.id)}
                        className="min-h-11 cursor-pointer text-start font-bold after:absolute after:inset-0"
                      >
                        {matchNames[c.kind]}
                      </button>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  {
                    name: "الأهمية",
                    cell: (c) => (
                      <Look tone={severity(c.kind)}>{severityNames[severity(c.kind)]}</Look>
                    ),
                  },
                  {
                    name: "الطلب",
                    cell: (c) => c.order_no ?? "بلا طلب",
                    className: "tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "المتوقع",
                    cell: (c) => money(c.expected),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "الفعلي",
                    cell: (c) => money(c.actual),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "قيمة الفرق",
                    cell: (c) => <Money value={(c.actual ?? 0) - (c.expected ?? 0)} />,
                    className: "@max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "اكتُشف",
                    cell: (c) => moment(c.detected_at),
                    className: "tabular-nums @max-3xl:order-2",
                  },
                  {
                    name: "المراجعة",
                    cell: (c) => caseNames[c.status],
                    className: "font-semibold @max-3xl:order-2",
                  },
                ]}
              />
              <Pager page={page} pages={d.pages} go={(p) => place.change({ page: p || null })} />
            </div>
          )}
          {one && <CasePanel key={one.id} item={one} close={() => setOpened(null)} />}
        </>
      )}
    </Frame>
  );
}

function CasePanel({ item: c, close }: { item: Case; close: () => void }) {
  const review = useServerFn(reviewCaseFn);
  const client = useQueryClient();
  const [status, setStatus] = useState<CaseState>(c.status);
  const [note, setNote] = useState("");
  const save = useSaveOnce({
    mutationFn: (_: null) => review({ data: { id: c.id, seen: c.status, status, note } }),
    onSuccess: () => {
      toast.success("حُفظت المراجعة.");
      close();
    },
    onError: (error) =>
      saveFailed(
        error.message === "changed"
          ? "غيّر شخص آخر هذه الحالة. راجعها ثم حاول مرة أخرى."
          : "لم تُحفظ المراجعة. حاول مرة أخرى.",
      ),
    onSettled: () => client.invalidateQueries({ queryKey: ["report"] }),
  });
  const needsNote = status === "resolved" && note.trim().length < 3;
  const same = status === c.status && note.trim() === "";
  return (
    <DetailPanel
      title={matchNames[c.kind]}
      description={matchReasons[c.kind]}
      close={close}
      dirty={!same}
      onSubmit={() => !same && !needsNote && save.mutate(null)}
      footer={(leave) => (
        <>
          <Button type="submit" loading={save.isPending} disabled={same || needsNote}>
            حفظ المراجعة
          </Button>
          <Button type="button" variant="secondary" onClick={leave}>
            إغلاق
          </Button>
        </>
      )}
    >
      <dl className="divide-y">
        <Line name="المتوقع">{money(c.expected)}</Line>
        <Line name="الفعلي">{money(c.actual)}</Line>
        <Line name="الفرق">{money((c.actual ?? 0) - (c.expected ?? 0))}</Line>
        <Line name="المرجع">{<Ref>{c.reference}</Ref>}</Line>
        <Line name="اكتُشف">{moment(c.detected_at)}</Line>
        <Line name="الطلب">
          <OrderLink of={c} />
        </Line>
      </dl>
      <div className="space-y-2">
        <p aria-hidden className="text-sm font-medium">
          حالة المراجعة
        </p>
        <Chips
          compact
          label="حالة المراجعة"
          value={status}
          pick={setStatus}
          options={CASE_STATES.map((value) => ({ value, name: caseNames[value] }))}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="case-note">
          {status === "resolved" ? "كيف عولج الفرق؟ (مطلوب)" : "ملاحظة"}
        </Label>
        <Textarea
          id="case-note"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          إغلاق الفرق لا يغيّر مبلغ العملية ولا الطلب. السجل لا يُحذف.
        </p>
      </div>
      <section>
        <h3 className="font-bold">سجل المراجعة</h3>
        {c.events.length === 0 ? (
          <p className="text-muted-foreground">لم يراجعه أحد بعد.</p>
        ) : (
          <ol className="divide-y">
            {c.events.map((e) => (
              <li key={e.id} className="py-2.5">
                <p className="font-semibold">{caseNames[e.status]}</p>
                {e.note && <p className="whitespace-pre-line wrap-anywhere">{e.note}</p>}
                <p className="text-sm text-muted-foreground">
                  <bdi>{e.actor}</bdi>، {moment(e.created_at)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </DetailPanel>
  );
}

// Settlements.

function Settlements({ place }: Props) {
  const load = useServerFn(settlementsFn);
  const report = useReport(["settlements", place.period], () =>
    load({ data: { period: place.period } }),
  );
  const d = report.data;
  const readable = d?.money.sync?.settlements_ok === true;
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      compared={false}
      old={report.isPlaceholderData}
      exported={{ report: "settlements", period: place.period }}
    >
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : (
        <>
          <SyncBar period={place.period} sync={d.money.sync} configured={d.configured} />
          {!readable ? (
            <EmptyState icon={Inbox} title="البيانات غير متوفرة">
              {d.money.sync
                ? "مفتاح ميسر الحالي لا يسمح بقراءة التسويات. اطلب من ميسر تفعيل واجهة التسويات للحساب."
                : "اقرأ بيانات ميسر أولًا لتظهر التسويات."}
            </EmptyState>
          ) : d.rows.length === 0 ? (
            <EmptyState icon={Inbox} title="لم يسجل ميسر تسويات في هذه الفترة" />
          ) : (
            <section>
              <SectionHeader
                title="التسويات الفعلية"
                detail={`${d.money.settlements} تسوية، ${money(d.money.settled)}`}
              />
              <DataTable
                label="التسويات"
                rows={d.rows}
                rowKey={(s) => s.id}
                columns={[
                  {
                    name: "التاريخ",
                    cell: (s) => (
                      <span className="font-bold tabular-nums">{moment(s.created_at)}</span>
                    ),
                    className: "@max-3xl:flex-1",
                  },
                  {
                    name: "المرجع",
                    cell: (s) => <Ref>{s.id}</Ref>,
                    className: "@max-3xl:order-2 @max-3xl:w-full @3xl:max-w-48 wrap-anywhere",
                  },
                  {
                    name: "العمليات",
                    cell: (s) => `${s.found} من ${s.lines}`,
                    className: "tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "رسوم العمليات",
                    cell: (s) => money(s.fees),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "رسوم التحويل",
                    cell: (s) => money(s.fee),
                    className: "whitespace-nowrap tabular-nums @max-3xl:order-2",
                    labelled: true,
                  },
                  {
                    name: "التدقيق",
                    cell: (s) =>
                      s.found !== s.lines ? (
                        <Look tone="info">غير مكتملة</Look>
                      ) : s.total === s.amount ? (
                        <Look tone="good">مجموعها صحيح</Look>
                      ) : (
                        <Look tone="critical">فرق {money(s.total - s.amount)}</Look>
                      ),
                    className: "@max-3xl:order-2",
                  },
                  { name: "المحوّل", cell: (s) => <Money value={s.amount - s.fee} /> },
                ]}
              />
              <p className="mt-2 text-sm text-muted-foreground">
                هذا ما يقول ميسر إنه حوّله. وصوله إلى البنك يُراجع من كشف الحساب.
              </p>
            </section>
          )}
        </>
      )}
    </Frame>
  );
}

// Closing the day.

type Day = Awaited<ReturnType<typeof closingFn>>;
type Snapshot = Day["current"];
const snapshotNames = {
  completed: ["الطلبات المكتملة", "count"],
  gross: ["إجمالي المبيعات", "money"],
  net: ["صافي المبيعات", "money"],
  electronic: ["المدفوعات الإلكترونية", "money"],
  at_pickup: ["التحصيل عند الاستلام", "money"],
  owed: ["لم يُحصَّل من طلبات اليوم", "money"],
  refunded: ["الاستردادات المكتملة", "money"],
  pending: ["الاستردادات المعلقة", "money"],
  failed: ["الاستردادات المتعثرة", "money"],
  cases: ["الفروقات المالية المفتوحة", "count"],
} as const satisfies Partial<Record<keyof Snapshot, readonly [string, "count" | "money"]>>;
type SnapshotKey = keyof typeof snapshotNames;
const Figures = ({ of: s, keys }: { of: Snapshot; keys: SnapshotKey[] }) => (
  <dl className="divide-y">
    {keys.map((key) => (
      <Line key={key} name={snapshotNames[key][0]}>
        {show(snapshotNames[key][1], s[key])}
      </Line>
    ))}
  </dl>
);

function ClosingPage({ place }: Props) {
  const load = useServerFn(closingFn);
  const today = businessDate(place.now);
  const asked = dateText.safeParse(place.query.get("date"));
  const date = asked.success && asked.data <= today ? asked.data : addDays(today, -1);
  const report = useReport(["closing", date], () => load({ data: { date } }));
  const d = report.data;
  const closed = d?.history[0]?.kind === "closed";
  return (
    <Frame
      place={place}
      answer={d}
      error={report.error}
      dated={false}
      old={report.isPlaceholderData}
    >
      <section className={`flex flex-wrap items-end gap-x-5 gap-y-3 p-5 ${SURFACE}`}>
        <div className="space-y-2">
          <Label htmlFor="closing-date">يوم العمل</Label>
          <Input
            id="closing-date"
            type="date"
            max={today}
            value={date}
            onChange={(e) =>
              dateText.safeParse(e.target.value).success && place.change({ date: e.target.value })
            }
            className="w-48"
          />
        </div>
        <p className="min-w-0 flex-1 basis-60 text-muted-foreground">
          {dateName(date)}، من 6 صباحًا إلى 6 صباح اليوم التالي.
        </p>
        {closed && (
          <ExportMenu
            request={{
              report: "closing",
              period: { preset: null, from: date, to: date, compare: "none" },
            }}
          />
        )}
      </section>
      {d && d.missing.filter((m) => m !== date).length > 0 && (
        <div>
          <p className="mb-2 font-semibold">أيام لها مبيعات ولم تُغلق في آخر 30 يومًا</p>
          <Chips
            label="أيام لم تُغلق"
            value={date}
            pick={(next) => place.change({ date: next })}
            options={d.missing.slice(0, 10).map((m) => ({ value: m, name: dateName(m) }))}
          />
        </div>
      )}
      {!d ? (
        <Status error={report.error} retry={() => void report.refetch()} />
      ) : !d.over ? (
        <section className={`p-5 ${SURFACE}`}>
          <h2 className="text-xl font-bold">اليوم لم ينتهِ بعد</h2>
          <p className="mb-3 text-muted-foreground">
            يمكن إغلاقه بعد الساعة 6 صباحًا. الأرقام حتى الآن:
          </p>
          <Figures of={d.current} keys={Object.keys(snapshotNames) as SnapshotKey[]} />
        </section>
      ) : closed ? (
        <Closed day={d} />
      ) : (
        <Wizard key={`${date}-${d.history[0]?.id ?? 0}`} day={d} place={place} />
      )}
      {d && d.history.length > 0 && (
        <section>
          <SectionHeader title="سجل هذا اليوم" />
          <DataTable
            label="سجل الإغلاق"
            rows={d.history}
            rowKey={(c) => c.id}
            columns={[
              {
                name: "الإجراء",
                cell: (c) => (
                  <span className="font-bold">{c.kind === "closed" ? "إغلاق" : "إعادة فتح"}</span>
                ),
              },
              { name: "الوقت", cell: (c) => moment(c.created_at), className: "tabular-nums" },
              {
                name: "الموظف",
                cell: (c) => <bdi>{c.actor}</bdi>,
                className: "@max-3xl:order-2 wrap-anywhere",
              },
              {
                name: "المبلغ المُدخل",
                cell: (c) => money(c.declared),
                className: "tabular-nums @max-3xl:order-2",
                labelled: true,
              },
              {
                name: "الملاحظة",
                cell: (c) => c.note ?? "—",
                className: "@max-3xl:order-2 @max-3xl:w-full wrap-anywhere",
              },
            ]}
          />
        </section>
      )}
    </Frame>
  );
}

const closingError = (error: Error) =>
  saveFailed(
    error.message === "changed"
      ? "سجّل شخص آخر هذا اليوم قبلك. راجعه أولًا."
      : error.message === "note_needed"
        ? "تغيرت الأرقام قبل الحفظ. راجعها واكتب السبب."
        : "لم يُحفظ الإغلاق. حاول مرة أخرى.",
  );

/** What was closed never changes. What came after it is shown beside it. */
function Closed({ day }: { day: Day }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const reopen = useServerFn(reopenDayFn);
  const client = useQueryClient();
  const last = day.history[0]!;
  const s = last.snapshot!;
  const save = useSaveOnce({
    mutationFn: (_: null) => reopen({ data: { date: day.date, seen: last.id, note } }),
    onSuccess: () => {
      setAsking(false);
      toast.success("أُعيد فتح اليوم.");
    },
    onError: closingError,
    onSettled: () => client.invalidateQueries({ queryKey: ["report"] }),
  });
  const moved = (Object.keys(snapshotNames) as SnapshotKey[]).filter(
    (k) => s[k] !== day.current[k],
  );
  const difference = last.declared === null ? null : last.declared - s.at_pickup;
  return (
    <section className={`p-5 ${SURFACE}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-xl font-bold">ملخص الإغلاق</h2>
        <Button variant="outline" onClick={() => setAsking(true)}>
          إعادة فتح اليوم
        </Button>
      </div>
      <p className="text-muted-foreground">
        أغلقه <bdi>{last.actor}</bdi> في {moment(last.created_at)}.
      </p>
      <div className="mt-3 grid gap-x-10 @3xl:grid-cols-2">
        <Figures of={s} keys={["completed", "gross", "net", "electronic", "refunded"]} />
        <dl className="divide-y @max-3xl:border-t">
          <Line name="التحصيل عند الاستلام، المتوقع">{money(s.at_pickup)}</Line>
          <Line name="المبلغ الذي أُدخل">
            {last.declared === null ? "لم يُدخل" : money(last.declared)}
          </Line>
          <Line name="الفرق">
            {difference === null ? (
              "غير معروف"
            ) : difference === 0 ? (
              <Look tone="good">لا يوجد فرق</Look>
            ) : (
              <Look tone="critical">
                {difference > 0 ? "زيادة" : "نقص"} {money(Math.abs(difference))}
              </Look>
            )}
          </Line>
          <Line name="لم يُحصَّل">{money(s.owed)}</Line>
          <Line name="استردادات معلقة ومتعثرة">{money(s.pending + s.failed)}</Line>
        </dl>
      </div>
      {last.note && (
        <p className="mt-3 whitespace-pre-line border-t pt-3 wrap-anywhere">
          الملاحظة: {last.note}
        </p>
      )}
      {moved.length > 0 && (
        <div className="mt-4 border-t pt-4">
          <h3 className="font-bold">تغيّر بعد الإغلاق</h3>
          <p className="text-muted-foreground">
            الإغلاق محفوظ كما كان. هذه تسويات لاحقة، مثل استرداد متأخر أو تأكيد دفع.
          </p>
          <dl className="divide-y">
            {moved.map((k) => (
              <Line key={k} name={snapshotNames[k][0]}>
                كان {show(snapshotNames[k][1], s[k])}، والآن{" "}
                {show(snapshotNames[k][1], day.current[k])}
              </Line>
            ))}
          </dl>
        </div>
      )}
      <ConfirmationDialog
        open={asking}
        setOpen={setAsking}
        title="إعادة فتح اليوم؟"
        description="يبقى الإغلاق الأول في السجل باسم من أغلقه، ثم يمكن تسجيل إغلاق جديد."
        busy={save.isPending}
        more={
          <Button
            disabled={note.trim().length < 3}
            loading={save.isPending}
            onClick={() => save.mutate(null)}
          >
            إعادة الفتح
          </Button>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="reopen-note">السبب (مطلوب)</Label>
          <Textarea
            id="reopen-note"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </ConfirmationDialog>
    </section>
  );
}

const steps = [
  "أرقام اليوم",
  "الطلبات المفتوحة",
  "الفروقات والاستردادات",
  "المبلغ الفعلي",
  "شرح الفروقات",
  "التأكيد",
];

function Wizard({ day, place }: { day: Day; place: Place }) {
  const [step, setStep] = useState(0);
  const [text, setText] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [note, setNote] = useState("");
  useUnsavedWarning(Boolean(text || note), "الإغلاق اليومي");
  const close = useServerFn(closeDayFn);
  const client = useQueryClient();
  const s = day.current;
  const typed = /^\d{1,7}([.,]\d{1,2})?$/.test(text.trim())
    ? Math.round(Number(text.trim().replace(",", ".")) * 100)
    : null;
  const declared = unknown ? null : typed;
  const difference = declared === null ? null : declared - s.at_pickup;
  const reasons = [
    unknown && "لم يُدخل المبلغ الفعلي.",
    difference &&
      `${difference > 0 ? "زيادة" : "نقص"} في التحصيل عند الاستلام: ${money(Math.abs(difference))}.`,
    s.open && `طلبات ما زالت مفتوحة: ${s.open}.`,
    s.cases && `فروقات مالية مفتوحة: ${s.cases}.`,
    s.failed_orders && `استردادات متعثرة: ${s.failed_orders}.`,
    s.pending_orders && `استردادات معلقة: ${s.pending_orders}.`,
  ].filter((x): x is string => Boolean(x));
  const save = useSaveOnce({
    mutationFn: (_: null) =>
      close({ data: { date: day.date, seen: day.history[0]?.id ?? null, declared, note } }),
    onSuccess: () => {
      toast.success("أُغلق اليوم.");
      top();
    },
    onError: closingError,
    onSettled: () => client.invalidateQueries({ queryKey: ["report"] }),
  });
  const ready =
    step === 3
      ? unknown || typed !== null
      : step === 4
        ? !reasons.length || note.trim().length >= 3
        : true;
  const only = { p: null, from: day.date, to: day.date };
  const bodies: ReactNode[] = [
    <Figures
      key="0"
      of={s}
      keys={["completed", "gross", "net", "electronic", "at_pickup", "refunded"]}
    />,
    <div key="1">
      {s.open === 0 ? (
        <Look tone="good">كل طلبات اليوم منتهية.</Look>
      ) : (
        <>
          <p>
            {s.open} طلب من هذا اليوم ما زال مفتوحًا
            {s.owed > 0 && `، منها ${money(s.owed)} تُدفع عند الاستلام`}. تدخل في مبيعات اليوم الذي
            تُستلم فيه.
          </p>
          <a href={behind(place, "arrived", only)} onClick={top} className={linkLook}>
            عرض طلبات اليوم
          </a>
        </>
      )}
    </div>,
    <div key="2">
      {s.cases + s.failed_orders + s.pending_orders === 0 ? (
        <Look tone="good">لا توجد فروقات ولا استردادات مفتوحة.</Look>
      ) : (
        <>
          <Figures of={s} keys={["cases", "failed", "pending"]} />
          <a href={place.link("payments/cases")} onClick={top} className={`${linkLook} me-5`}>
            الفروقات المالية
          </a>
          <a
            href={place.link("payments/refunds", {
              refund: s.failed_orders ? "failed" : "pending",
            })}
            onClick={top}
            className={linkLook}
          >
            الاستردادات
          </a>
        </>
      )}
    </div>,
    <div key="3" className="max-w-md space-y-4">
      <p>
        المتوقع من {s.at_pickup_orders} طلب دُفع في الفرع: <Money value={s.at_pickup} />. اكتب ما
        استلمه الفرع فعلًا، نقدًا وبالبطاقة معًا.
      </p>
      <div className="space-y-2">
        <Label htmlFor="declared">التحصيل عند الاستلام، الفعلي بالريال</Label>
        <Input
          id="declared"
          inputMode="decimal"
          dir="ltr"
          value={text}
          disabled={unknown}
          aria-invalid={text !== "" && typed === null}
          onChange={(e) => setText(e.target.value)}
        />
        {text !== "" && typed === null && !unknown && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            اكتب مبلغًا مثل 250 أو 250.50
          </p>
        )}
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={unknown}
          onChange={(e) => setUnknown(e.target.checked)}
          className="size-5 accent-primary"
        />
        لا أعرف المبلغ الفعلي
      </label>
    </div>,
    <div key="4" className="space-y-4">
      {reasons.length === 0 ? (
        <Look tone="good">المبلغ مطابق ولا شيء مفتوح. الملاحظة اختيارية.</Look>
      ) : (
        <ul className="list-disc space-y-1 ps-5 font-semibold">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <Label htmlFor="closing-note">{reasons.length ? "السبب (مطلوب)" : "ملاحظة"}</Label>
        <Textarea
          id="closing-note"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </div>,
    <div key="5">
      <dl className="divide-y">
        <Line name="يوم العمل">{dateName(day.date)}</Line>
        <Line name="صافي المبيعات">{money(s.net)}</Line>
        <Line name="التحصيل عند الاستلام، المتوقع">{money(s.at_pickup)}</Line>
        <Line name="الفعلي">{declared === null ? "غير معروف" : money(declared)}</Line>
        <Line name="الفرق">{difference === null ? "غير معروف" : money(difference)}</Line>
        {note.trim() && <Line name="الملاحظة">{note}</Line>}
      </dl>
      <p className="mt-2 text-muted-foreground">
        يقرأ الخادم الأرقام مرة أخرى لحظة الإغلاق ويحفظها باسمك. إعادة الفتح تبقى ممكنة وتُسجَّل.
      </p>
    </div>,
  ];
  return (
    <section className={`p-5 ${SURFACE}`}>
      <p className="text-sm tabular-nums text-muted-foreground">
        الخطوة {step + 1} من {steps.length}
      </p>
      <div aria-hidden className="mt-2 flex gap-1">
        {steps.map((name, i) => (
          <span
            key={name}
            className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-foreground" : "bg-muted"}`}
          />
        ))}
      </div>
      <h2 className="mt-4 text-xl font-bold">{steps[step]}</h2>
      <div className="mt-3 min-h-40">{bodies[step]}</div>
      <div className="mt-5 flex flex-wrap gap-2">
        {step < steps.length - 1 ? (
          <Button disabled={!ready} onClick={() => setStep(step + 1)}>
            التالي
          </Button>
        ) : (
          <Button loading={save.isPending} onClick={() => save.mutate(null)}>
            إغلاق اليوم
          </Button>
        )}
        {step > 0 && (
          <Button variant="secondary" disabled={save.isPending} onClick={() => setStep(step - 1)}>
            السابق
          </Button>
        )}
      </div>
    </section>
  );
}
