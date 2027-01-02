import type { SupabaseClient } from "@supabase/supabase-js";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Banknote,
  Car,
  Check,
  ChefHat,
  Copy,
  Ellipsis,
  Phone,
  Printer,
  SearchX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";

import { ConfirmationDialog, EmptyState, Status, StatusBadge, SURFACE } from "@/components/panel";
import { Receipt, type Paper } from "@/components/receipt";
import { StageTimer, TotalTime } from "@/components/stage-timer";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { saveFailed } from "@/hooks/use-panel";
import { supabase } from "@/integrations/supabase/client";
import { payName, riyadh, splitCar, typeName, type Sale } from "@/lib/admin";
import { moveOrderFn, retryRefundFn } from "@/lib/cashier.functions";
import {
  formatSpan,
  needsReview,
  paymentLabel,
  stageNames,
  statusLabel,
  timelineOf,
  timing,
  type Operations,
  type OrderEvent,
} from "@/lib/operations";
import { AT_PICKUP, formatSar, isOwed } from "@/lib/orders";
import { store, stored } from "@/lib/storage";

const db = supabase as unknown as SupabaseClient;

const rejectReasons = ["صنف غير متوفر", "الفرع مزدحم", "الفرع على وشك الإغلاق"];
const noShowReasons = ["لم يحضر العميل", "ألغاه العميل"];

export type FullOrder = Omit<Sale, "paid_at"> & {
  delivery_address: string | null;
  subtotal: number;
  delivery_fee: number;
  reject_reason: string | null;
  created_at: string;
  paid_at: string | null;
  accepted_at: string | null;
  ready_at: string | null;
  closed_at: string | null;
};

type Movable = Pick<
  Sale,
  "id" | "order_no" | "fulfilment" | "total" | "status" | "payment_status" | "payment_id"
>;

function useMove(order: Movable) {
  const client = useQueryClient();
  const move = useServerFn(moveOrderFn);
  // The same order has a button in the list and one in its details: one press turns both off.
  const mutationKey = ["move", order.id];
  const busy = useIsMutating({ mutationKey }) > 0;
  const run = useMutation({
    mutationKey,
    mutationFn: (data: Parameters<typeof move>[0]["data"]) => move({ data }),
    onSuccess: (result, data) => {
      if (data.to !== "rejected") return;
      if (isOwed(order)) toast.success(`أُلغي الطلب ${order.order_no}. لم يُدفع شيء.`);
      else if (result.refunded) toast.success(`رُفض الطلب ${order.order_no} وأُعيد المبلغ.`);
      else toast.error(`رُفض الطلب ${order.order_no}، لكن الاسترداد لم يكتمل.`);
    },
    // The server moves an order only from the state this screen saw. Otherwise someone else was first.
    onError: (error) =>
      error.message === "order_changed"
        ? toast.info("تم تحديث الطلب من جهاز آخر")
        : saveFailed("لم يُحفظ التغيير. حدّثنا الطلب، فراجع حالته ثم حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["orders"] }),
  });
  const mutate = (data: Parameters<typeof run.mutate>[0]) => {
    // Asked at the press itself: a quick second press comes before the button is drawn as off.
    if (!client.isMutating({ mutationKey })) run.mutate(data);
  };
  return { mutate, isPending: run.isPending, busy };
}

/** Asks for the money again. The server looks at the payment first, so it is never returned twice. */
export function RetryRefund({
  id,
  className,
  done,
}: {
  id: string;
  className?: string;
  /** Whatever the answer was. */
  done?: () => void;
}) {
  const client = useQueryClient();
  const retry = useServerFn(retryRefundFn);
  const mutationKey = ["refund", id];
  const busy = useIsMutating({ mutationKey }) > 0;
  const run = useMutation({
    mutationKey,
    mutationFn: () => retry({ data: { id } }),
    onSuccess: ({ refunded }) =>
      refunded ? toast.success("أُعيد المبلغ للعميل.") : toast.error("لم يكتمل الاسترداد."),
    onError: () => saveFailed("لم يكتمل الاسترداد. حاول مرة أخرى."),
    onSettled: () => {
      done?.();
      return Promise.all(
        ["orders", "report"].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  return (
    <Button
      variant="destructive"
      className={className}
      loading={busy}
      onClick={() => client.isMutating({ mutationKey }) || run.mutate()}
    >
      إعادة محاولة الاسترداد
    </Button>
  );
}

/** The one button that moves the order to its next state. */
export function NextStep({
  order,
  inList = false,
  className,
}: {
  order: Movable;
  /** In the list only a new order gets the strong button. */
  inList?: boolean;
  className?: string;
}) {
  const run = useMove(order);
  const [collecting, setCollecting] = useState(false);
  const owed = isOwed(order);
  const step =
    order.status === "new"
      ? ({ to: "accepted", name: "قبول الطلب" } as const)
      : order.status === "accepted"
        ? ({ to: "ready", name: "الطلب جاهز" } as const)
        : order.status === "ready"
          ? ({
              to: "collected",
              name:
                order.fulfilment === "delivery"
                  ? "سُلّم للمندوب"
                  : owed
                    ? "تأكيد الاستلام والتحصيل"
                    : "تسليم الطلب",
            } as const)
          : null;
  if (!step) return null;
  const go = () => run.mutate({ to: step.to, id: order.id });
  const cash = owed && step.to === "collected";
  return (
    <>
      <Button
        size="lg"
        variant={inList && order.status !== "new" ? "outline" : "default"}
        className={`min-w-36 print:hidden ${className ?? ""}`}
        loading={run.isPending}
        disabled={run.busy}
        onClick={cash ? () => setCollecting(true) : go}
      >
        {step.name}
      </Button>
      {cash && (
        <ConfirmationDialog
          open={collecting}
          setOpen={setCollecting}
          title={`هل استلمت ${formatSar(order.total)} ر.س؟`}
          description={`يُسجَّل الطلب ${order.order_no} مدفوعًا ومكتملًا. لا يمكن التراجع.`}
          cancel="ليس بعد"
          more={
            <Button
              onClick={() => {
                setCollecting(false);
                go();
              }}
            >
              نعم، استلمت المبلغ
            </Button>
          }
        />
      )}
    </>
  );
}

export function OrderPage({
  id,
  viewOnly,
  back,
  close,
  pane,
  ops,
  attributed,
}: {
  id: string;
  viewOnly: boolean;
  /** The page this order was opened from. */
  back: string;
  close: () => void;
  /** Beside the queue, not in place of it. */
  pane: boolean;
  ops: Operations;
  /** The database keeps who did what. */
  attributed: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { data, error, refetch } = useQuery({
    queryKey: ["orders", "one", id],
    queryFn: async () => {
      const result = await db
        .from("orders")
        .select(
          "id, order_no, customer_name, customer_phone, fulfilment, delivery_address, note, items, subtotal, delivery_fee, total, status, payment_status, payment_id, reject_reason, created_at, paid_at, accepted_at, ready_at, closed_at",
        )
        .eq("id", id)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data as FullOrder | null;
    },
    refetchInterval: 30_000,
  });
  const loaded = Boolean(data);
  useEffect(() => {
    if (!pane) window.scrollTo(0, 0);
    // Someone walking through the queue with the arrows stays in the queue.
    if (!document.activeElement?.closest("#order-queue"))
      heading.current?.focus({ preventScroll: true });
    // Only when another order opens, not when the window changes its width.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loaded]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // An open menu or dialog takes the key first.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as Element).closest?.("input, textarea, select, [role=dialog]")) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const [paper, setPaper] = useState<Paper>("customer");
  const print = (next: Paper) => {
    flushSync(() => setPaper(next));
    window.print();
    setPaper("customer");
  };

  return (
    <div className={`space-y-4 ${pane ? "" : "mx-auto max-w-5xl"}`}>
      <div className="flex items-start gap-x-2 sm:gap-x-3">
        <Button asChild variant="ghost" size="icon" className="-ms-2 print:hidden">
          <a
            href={`#${back}`}
            aria-label={pane ? "إغلاق الطلب" : "رجوع"}
            title={pane ? "إغلاق الطلب" : "رجوع"}
            onClick={(event) => {
              event.preventDefault();
              close();
            }}
          >
            {pane ? (
              <X aria-hidden className="!size-5" />
            ) : (
              <ArrowRight aria-hidden className="!size-6" />
            )}
          </a>
        </Button>
        {data && (
          <>
            <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <h2
                ref={heading}
                tabIndex={-1}
                className="text-xl font-bold tabular-nums outline-none sm:text-2xl"
              >
                طلب رقم {data.order_no}
              </h2>
              <StatusBadge status={data.status}>{statusLabel(data)}</StatusBadge>
              <StageTimer order={data} ops={ops} />
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label="طباعة ملخص العميل"
              title="طباعة ملخص العميل"
              onClick={() => print("customer")}
            >
              <Printer aria-hidden className="!size-5" />
            </Button>
            <DropdownMenu dir="rtl" modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="إجراءات أخرى"
                  title="إجراءات أخرى"
                >
                  <Ellipsis aria-hidden className="!size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuItem
                  className="min-h-11 gap-3 text-base"
                  onSelect={() => print("kitchen")}
                >
                  <ChefHat aria-hidden className="size-5" />
                  طباعة تذكرة المطبخ
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="min-h-11 gap-3 text-base"
                  onSelect={() => print("customer")}
                >
                  <Printer aria-hidden className="size-5" />
                  طباعة ملخص العميل
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="min-h-11 gap-3 text-base"
                  onSelect={() => void copy(data.customer_phone)}
                >
                  <Copy aria-hidden className="size-5" />
                  نسخ رقم الجوال
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Receipt order={data} paper={paper} />
          </>
        )}
      </div>
      {data === null ? (
        <EmptyState icon={SearchX} title="هذا الطلب غير موجود." />
      ) : data ? (
        <Details order={data} viewOnly={viewOnly} ops={ops} attributed={attributed} />
      ) : (
        <Status error={error} retry={() => void refetch()} />
      )}
    </div>
  );
}

const copy = (text: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success("نُسخ الرقم."),
    () => toast.error("تعذّر النسخ من هذا المتصفح."),
  );

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className={`break-inside-avoid p-5 ${SURFACE}`}>
    <h3 className="mb-3 text-lg font-bold">{title}</h3>
    {children}
  </section>
);

const clock = (time: string) =>
  riyadh(time, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const day = (time: string) => riyadh(time, { weekday: "long", day: "numeric", month: "long" });

/** Line numbers only. Anything else in there is not ours. */
function readTicks(key: string): number[] {
  try {
    const value: unknown = JSON.parse(stored(key, "sessionStorage") ?? "[]");
    return Array.isArray(value) ? value.filter((line) => Number.isInteger(line)) : [];
  } catch {
    return [];
  }
}

/** shortcut: the ticks stay on this device; save them with the order when two screens must share them. */
function useTicks(id: string) {
  const key = `prepared-${id}`;
  const [done, setDone] = useState(() => readTicks(key));
  const tick = (line: number) => {
    const next = done.includes(line) ? done.filter((i) => i !== line) : [...done, line];
    store(key, JSON.stringify(next), "sessionStorage");
    setDone(next);
  };
  return [done, tick] as const;
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="flex flex-wrap justify-between gap-x-4">
    <dt className="text-muted-foreground">{name}</dt>
    <dd className="font-semibold tabular-nums">{children}</dd>
  </div>
);

function Details({
  order,
  viewOnly,
  ops,
  attributed,
}: {
  order: FullOrder;
  viewOnly: boolean;
  ops: Operations;
  attributed: boolean;
}) {
  const { toCar, note } = splitCar(order.note);
  const owed = isOwed(order);
  const online = order.payment_id && order.payment_id !== AT_PICKUP;
  const preparing = order.status === "accepted" && !viewOnly;
  const [ticks, tick] = useTicks(order.id);
  const done = ticks.filter((line) => line < order.items.length);
  const facts = [
    ["الاستلام", typeName(order)],
    ["الدفع", paymentLabel(order)],
    ["المبلغ", `${formatSar(order.total)} ر.س`],
    ["منذ وصوله", <TotalTime key="total" order={order} ops={ops} />],
  ] as const;

  return (
    <>
      <section aria-label="ملخص الطلب" className={`space-y-4 p-5 ${SURFACE}`}>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl:grid-cols-4">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {toCar && (
          <p className="flex items-center gap-2 rounded-lg bg-brand-subtle p-3 text-lg font-bold text-brand">
            <Car aria-hidden className="size-6 shrink-0" />
            {toCar}
          </p>
        )}
        {note && (
          <p className="whitespace-pre-line rounded-lg bg-warning-subtle p-3 text-lg font-bold">
            ملاحظة: {note}
          </p>
        )}
        {owed && (
          <div className="flex items-center gap-3 rounded-lg bg-destructive-subtle p-3 font-bold text-money-owed">
            <Banknote aria-hidden className="size-6 shrink-0" />
            <p className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
              يجب تحصيل المبلغ عند الاستلام
              <span className="text-xl tabular-nums">{formatSar(order.total)} ر.س</span>
            </p>
          </div>
        )}
        {needsReview(order) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-destructive-subtle p-3 font-bold text-destructive">
            <p>لم يُعَد {formatSar(order.total)} ر.س للعميل بعد.</p>
            {!viewOnly && <RetryRefund id={order.id} />}
          </div>
        )}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Card title="الأصناف">
          {preparing && (
            <div className="-mt-1 mb-3 space-y-2">
              <p role="status" className="text-muted-foreground">
                {done.length === order.items.length
                  ? "جُهّزت كل الأصناف. اضغط «الطلب جاهز»."
                  : done.length
                    ? `تم تجهيز ${done.length} من ${order.items.length} أصناف`
                    : "اضغط على الصنف عند تجهيزه."}
              </p>
              <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-success transition-[width]"
                  style={{ width: `${(done.length / order.items.length) * 100}%` }}
                />
              </div>
            </div>
          )}
          <ul className="divide-y">
            {order.items.map((line, i) => (
              <li
                key={i}
                className={`relative flex gap-3 py-3 first:pt-0 ${done.includes(i) ? "text-muted-foreground" : ""}`}
              >
                {preparing && (
                  <Checkbox
                    aria-label={`جُهّز ${line.name}`}
                    checked={done.includes(i)}
                    onCheckedChange={() => tick(i)}
                    // The whole line can be tapped, not only the small box.
                    className="mt-1 size-6 shrink-0 after:absolute after:inset-0"
                  />
                )}
                <span className="text-lg font-bold tabular-nums text-brand">{line.quantity}×</span>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold">{line.name}</p>
                  {line.choices.length > 0 && (
                    <ul aria-label="الإضافات والتعديلات" className="my-1 flex flex-wrap gap-1.5">
                      {line.choices.map((choice) => (
                        <li
                          key={choice}
                          // What to leave out is the easiest thing to miss.
                          className={`rounded-md px-2 py-0.5 font-semibold ${
                            /^(بدون|بلا|من غير)\s/.test(choice)
                              ? "bg-destructive-subtle text-destructive"
                              : "bg-secondary"
                          }`}
                        >
                          {choice}
                        </li>
                      ))}
                    </ul>
                  )}
                  {line.note && (
                    <p className="mt-1 rounded-md bg-warning-subtle px-2 py-1 font-bold">
                      ملاحظة: {line.note}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-end tabular-nums">
                  <p className="font-bold">{formatSar(line.total)} ر.س</p>
                  {line.quantity > 1 && (
                    <p className="text-sm text-muted-foreground">
                      {formatSar(line.unit_price)} للواحد
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card title="العميل">
            <p className="font-semibold">{order.customer_name}</p>
            <a
              href={`tel:${order.customer_phone}`}
              className="inline-flex min-h-11 items-center gap-1.5 underline"
            >
              <Phone aria-hidden className="size-4" />
              <span dir="ltr">{order.customer_phone}</span>
            </a>
            {order.delivery_address && <Address text={order.delivery_address} />}
          </Card>
          <Card title="الدفع">
            <dl className="space-y-2">
              <Row name="مجموع الأصناف">{formatSar(order.subtotal)} ر.س</Row>
              {order.delivery_fee > 0 && (
                <Row name="رسوم التوصيل">{formatSar(order.delivery_fee)} ر.س</Row>
              )}
              <div className="flex justify-between gap-4 border-y py-2 text-xl font-bold tabular-nums">
                <dt>الإجمالي</dt>
                <dd>{formatSar(order.total)} ر.س</dd>
              </div>
              <Row name="الطريقة">{payName(order)}</Row>
              <Row name="الحالة">{paymentLabel(order)}</Row>
              {online && (
                <Row name="رقم العملية">
                  <span dir="ltr" className="break-all text-sm">
                    {order.payment_id}
                  </span>
                </Row>
              )}
            </dl>
          </Card>
          <Card title="سجل الطلب">
            <Timeline order={order} ops={ops} attributed={attributed} />
          </Card>
        </div>
      </div>
      {!viewOnly && order.payment_status === "paid" && <Actions order={order} />}
    </>
  );
}

function Timeline({
  order,
  ops,
  attributed,
}: {
  order: FullOrder;
  ops: Operations;
  attributed: boolean;
}) {
  const { data: events = [] } = useQuery({
    // Under the orders, so every change of an order also reads its history again.
    queryKey: ["orders", "events", order.id],
    enabled: attributed,
    queryFn: async () => {
      const { data, error } = await db
        .from("order_events")
        .select("event, actor, created_at")
        .eq("order_id", order.id)
        .order("created_at");
      if (error) throw error;
      return data as OrderEvent[];
    },
  });
  const steps = timelineOf(order, events);
  // The times alone tell this, so the clock is not needed here.
  const { stage } = timing(order, 0, ops);
  let shown = "";
  return (
    <ol>
      {steps.map((step, i) => {
        const date = step.at ? day(step.at) : shown;
        const newDay = date !== shown;
        shown = date;
        const last = i === steps.length - 1 && !stage;
        return (
          <li key={i} className={`relative flex gap-3 ${last ? "" : "pb-4"}`}>
            {!last && (
              <span aria-hidden className="absolute bottom-0 start-2.5 top-6 w-px bg-border" />
            )}
            <span
              aria-hidden
              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${
                step.bad
                  ? "bg-destructive text-destructive-foreground"
                  : step.money
                    ? "bg-success text-background"
                    : "bg-foreground text-background"
              }`}
            >
              {step.bad ? (
                <X className="size-3.5" />
              ) : step.money ? (
                <Banknote className="size-3.5" />
              ) : (
                <Check className="size-3.5" />
              )}
            </span>
            <div className="min-w-0">
              {newDay && <p className="text-sm text-muted-foreground">{date}</p>}
              <p className={`font-semibold ${step.bad ? "text-destructive" : ""}`}>{step.name}</p>
              <p className="tabular-nums text-muted-foreground">
                {step.at ? clock(step.at) : "الوقت غير مسجّل"}
                {step.gap ? `، بعد ${formatSpan(step.gap)}` : ""}
                {step.by ? `، ${step.by}` : ""}
              </p>
            </div>
          </li>
        );
      })}
      {stage && (
        <li aria-current="step" className="flex gap-3">
          <span
            aria-hidden
            className="mt-0.5 size-5 shrink-0 rounded-full border-4 border-brand bg-card"
          />
          <p className="flex flex-wrap items-center gap-x-2 font-bold text-brand">
            {stageNames[stage]}
            <StageTimer order={order} ops={ops} />
          </p>
        </li>
      )}
    </ol>
  );
}

/** Stays at the bottom of the order, above the phone's bar, however long the order is. */
function Actions({ order }: { order: FullOrder }) {
  const run = useMove(order);
  const [rejecting, setRejecting] = useState(false);
  const owed = isOwed(order);
  const ready = order.status === "ready";
  const canReject =
    order.status === "new" || order.status === "accepted" || (order.status === "ready" && owed);
  if (order.status === "collected") return null;
  return (
    <div
      data-actions
      className={`sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex gap-2 p-3 shadow-float md:bottom-0 md:rounded-b-none ${SURFACE}`}
    >
      <NextStep order={order} className="min-w-0 flex-1" />
      {canReject && (
        <Button
          variant="ghost"
          className="h-12 text-destructive hover:text-destructive"
          disabled={run.busy}
          onClick={() => setRejecting(true)}
        >
          {ready ? "إلغاء الطلب" : "رفض الطلب"}
        </Button>
      )}
      <ConfirmationDialog
        open={rejecting}
        setOpen={setRejecting}
        title={`${ready ? "إلغاء" : "رفض"} الطلب ${order.order_no}؟`}
        description={`${owed ? "لم يدفع العميل شيئًا." : `سيُعاد ${formatSar(order.total)} ر.س للعميل.`} لا يمكن التراجع. اختر السبب:`}
        cancel="إبقاء الطلب"
      >
        <div className="grid gap-2">
          {(ready ? noShowReasons : rejectReasons).map((reason) => (
            <Button
              key={reason}
              variant="outline"
              size="lg"
              onClick={() => {
                setRejecting(false);
                run.mutate({ to: "rejected", id: order.id, reason });
              }}
            >
              {reason}
            </Button>
          ))}
        </div>
      </ConfirmationDialog>
    </div>
  );
}

/** The words of the address, then a link to the pin when the customer shared their location. */
function Address({ text }: { text: string }) {
  const [words, pin] = text.split(/\n(?=https:\/\/maps\.google\.com\/\?q=[-\d.,]+$)/);
  return (
    <p>
      {words}{" "}
      {pin && (
        <a
          href={pin}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center font-bold text-brand underline"
        >
          الموقع على الخريطة
        </a>
      )}
    </p>
  );
}
