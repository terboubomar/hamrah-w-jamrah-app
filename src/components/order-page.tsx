import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Banknote, Car, Phone, Printer } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { payName, riyadh, splitCar, stateName, typeName, type Sale } from "@/lib/admin";
import { moveOrderFn } from "@/lib/cashier.functions";
import { AT_PICKUP, formatSar, isOwed } from "@/lib/orders";

const db = supabase as unknown as SupabaseClient;

const rejectReasons = ["صنف غير متوفر", "الفرع مزدحم", "الفرع على وشك الإغلاق"];
const noShowReasons = ["لم يحضر العميل", "ألغاه العميل"];

type FullOrder = Omit<Sale, "paid_at"> & {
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
  return useMutation({
    mutationFn: (data: Parameters<typeof move>[0]["data"]) => move({ data }),
    onSuccess: (result, data) => {
      if (data.to !== "rejected") return;
      if (isOwed(order)) toast.success(`أُلغي الطلب ${order.order_no}. لم يُدفع شيء.`);
      else if (result.refunded) toast.success(`رُفض الطلب ${order.order_no} وأُعيد المبلغ.`);
      else toast.error(`رُفض الطلب ${order.order_no}، لكن الاسترداد لم يكتمل.`);
    },
    onError: () => toast.error("لم يُحفظ التغيير. ربما حدّثه جهاز آخر."),
    onSettled: () => client.invalidateQueries({ queryKey: ["orders"] }),
  });
}

/** The one button that moves the order to its next state. */
export function NextStep({ order, className }: { order: Movable; className?: string }) {
  const run = useMove(order);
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
                  : isOwed(order)
                    ? `استلمه ودفع ${formatSar(order.total)} ر.س`
                    : "استلمه العميل",
            } as const)
          : null;
  if (!step) return null;
  return (
    <Button
      className={`h-12 min-w-36 text-base print:hidden ${className ?? ""}`}
      disabled={run.isPending}
      onClick={() => run.mutate({ to: step.to, id: order.id })}
    >
      {step.name}
    </Button>
  );
}

export function OrderPage({ id, viewOnly }: { id: string; viewOnly: boolean }) {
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
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [id, loaded]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3">
        <Button asChild variant="ghost" size="icon" className="size-11 print:hidden">
          <a href="#" aria-label="رجوع" title="رجوع">
            <ArrowRight aria-hidden className="size-5" />
          </a>
        </Button>
        {data && (
          <>
            <h2
              ref={heading}
              tabIndex={-1}
              className="text-xl font-bold tabular-nums outline-none sm:text-2xl"
            >
              طلب رقم {data.order_no}
            </h2>
            <span
              className={`rounded-md px-2 py-0.5 font-semibold ${
                data.status === "new"
                  ? "bg-primary text-primary-foreground"
                  : data.status === "ready"
                    ? "bg-foreground text-background"
                    : `bg-card ${data.status === "rejected" ? "text-destructive" : ""}`
              }`}
            >
              {stateName(data)}
            </span>
            <Button
              variant="outline"
              className="ms-auto h-11 max-sm:px-3.5 print:hidden"
              onClick={() => window.print()}
            >
              <Printer aria-hidden className="size-4" />
              <span className="max-sm:sr-only">طباعة</span>
            </Button>
          </>
        )}
      </div>
      {data ? (
        <Details order={data} viewOnly={viewOnly} />
      ) : (
        <div className="space-y-4 rounded-xl bg-card p-10 text-center text-muted-foreground">
          <p>
            {error
              ? "تعذّر التحميل. تحقق من الإنترنت."
              : data === null
                ? "هذا الطلب غير موجود."
                : "جارٍ التحميل"}
          </p>
          {error && <Button onClick={() => void refetch()}>إعادة المحاولة</Button>}
        </div>
      )}
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="break-inside-avoid rounded-xl bg-card p-4">
    <h3 className="mb-3 text-lg font-bold">{title}</h3>
    {children}
  </section>
);

const when = (time: string) =>
  riyadh(time, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

function Details({ order, viewOnly }: { order: FullOrder; viewOnly: boolean }) {
  const { toCar, note } = splitCar(order.note);
  const owed = isOwed(order);
  const online = order.payment_id && order.payment_id !== AT_PICKUP;
  const facts = [
    ["وقت الطلب", when(order.paid_at ?? order.created_at)],
    ["النوع", typeName(order)],
    ["الدفع", payName(order)],
    ["المبلغ", `${formatSar(order.total)} ر.س`],
  ];
  const history = [
    ["أُنشئ الطلب", order.created_at],
    [online ? "دُفع إلكترونيًا" : "وصل للفرع", order.paid_at],
    ["قُبل وبدأ التحضير", order.accepted_at],
    ["جاهز", order.ready_at],
    [
      order.status === "rejected"
        ? `رُفض أو أُلغي${order.reject_reason ? `: ${order.reject_reason}` : ""}`
        : order.fulfilment === "delivery"
          ? "سُلّم للمندوب"
          : "استلمه العميل",
      order.closed_at,
    ],
  ].filter((step): step is [string, string] => Boolean(step[1]));

  return (
    <>
      <section aria-label="ملخص الطلب" className="space-y-4 rounded-xl bg-card p-4">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {toCar && (
          <p className="flex items-center gap-2 rounded-lg bg-primary p-3 text-lg font-bold text-primary-foreground">
            <Car aria-hidden className="size-6 shrink-0" />
            {toCar}
          </p>
        )}
        {note && (
          <p className="whitespace-pre-line rounded-lg bg-muted p-3 font-semibold">
            ملاحظة: {note}
          </p>
        )}
        {owed && (
          <p className="flex items-center gap-2 rounded-lg bg-foreground p-3 text-lg font-bold tabular-nums text-background">
            <Banknote aria-hidden className="size-6 shrink-0" />
            لم يُدفع. حصّل {formatSar(order.total)} ر.س عند الاستلام
          </p>
        )}
        {!viewOnly && order.payment_status === "paid" && <Actions order={order} />}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]">
        <Card title="الأصناف">
          <ul className="divide-y">
            {order.items.map((line, i) => (
              <li key={i} className="flex gap-3 py-3 first:pt-0">
                <span className="text-lg font-bold tabular-nums text-primary">
                  {line.quantity}×
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-semibold">{line.name}</p>
                  {line.choices.length > 0 && (
                    <p className="text-muted-foreground">{line.choices.join("، ")}</p>
                  )}
                  {line.note && (
                    <p className="mt-1 rounded-md bg-muted px-2 py-1 font-semibold">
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
          <dl className="space-y-2 border-t pt-3 tabular-nums">
            {order.delivery_fee > 0 && (
              <>
                <div className="flex justify-between gap-4">
                  <dt>مجموع الأصناف</dt>
                  <dd>{formatSar(order.subtotal)} ر.س</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>رسوم التوصيل</dt>
                  <dd>{formatSar(order.delivery_fee)} ر.س</dd>
                </div>
              </>
            )}
            <div className="flex justify-between gap-4 text-xl font-bold">
              <dt>الإجمالي</dt>
              <dd>{formatSar(order.total)} ر.س</dd>
            </div>
          </dl>
        </Card>

        <div className="grid gap-4">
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
          <Card title="سجل الطلب">
            <ol className="space-y-3">
              {history.map(([name, time]) => (
                <li key={name}>
                  <p className="font-semibold">{name}</p>
                  <p className="tabular-nums text-muted-foreground">{when(time)}</p>
                </li>
              ))}
            </ol>
            {online && (
              <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">
                رقم عملية الدفع{" "}
                <span dir="ltr" className="block break-all text-start">
                  {order.payment_id}
                </span>
              </p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Actions({ order }: { order: FullOrder }) {
  const run = useMove(order);
  const [rejecting, setRejecting] = useState(false);
  const owed = isOwed(order);
  const ready = order.status === "ready";
  const canReject =
    order.status === "new" || order.status === "accepted" || (order.status === "ready" && owed);
  return (
    <div className="flex flex-wrap gap-2 empty:hidden print:hidden">
      <NextStep order={order} className="flex-1 sm:max-w-sm" />
      {canReject && (
        <Button
          variant="ghost"
          className="h-12 text-base text-destructive hover:text-destructive"
          disabled={run.isPending}
          onClick={() => setRejecting(true)}
        >
          {ready ? "إلغاء الطلب" : "رفض الطلب"}
        </Button>
      )}
      <AlertDialog open={rejecting} onOpenChange={setRejecting}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="sm:text-start">
            <AlertDialogTitle>
              {ready ? "إلغاء" : "رفض"} الطلب {order.order_no}؟
            </AlertDialogTitle>
            <AlertDialogDescription>
              {owed ? "لم يدفع العميل شيئًا." : `سيُعاد ${formatSar(order.total)} ر.س للعميل.`} لا
              يمكن التراجع. اختر السبب:
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            {(ready ? noShowReasons : rejectReasons).map((reason) => (
              <Button
                key={reason}
                variant="outline"
                className="h-12"
                onClick={() => {
                  setRejecting(false);
                  run.mutate({ to: "rejected", id: order.id, reason });
                }}
              >
                {reason}
              </Button>
            ))}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">إبقاء الطلب</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
        <a href={pin} target="_blank" rel="noreferrer" className="font-bold text-primary underline">
          الموقع على الخريطة
        </a>
      )}
    </p>
  );
}
