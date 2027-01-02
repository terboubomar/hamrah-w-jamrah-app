// The live orders: the queue, its filters, and the two panes on a wide screen.
import {
  Banknote,
  Car,
  ListFilter,
  MessageSquareText,
  ShoppingBag,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { Filter } from "@/components/admin";
import { NextStep } from "@/components/order-page";
import { Chips, EmptyState, SearchInput, Status, StatusBadge, SURFACE } from "@/components/panel";
import { StageTimer, TotalTime } from "@/components/stage-timer";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNow } from "@/hooks/use-panel";
import { orderTypes, splitCar, typeName } from "@/lib/admin";
import {
  inFilter,
  keepPlaces,
  needsReview,
  noFilter,
  paymentLabel,
  queueOf,
  statusLabel,
  type Operations,
  type QueueFilter,
  type QueueOrder,
} from "@/lib/operations";
import { formatSar, isOwed, type OrderStatus } from "@/lib/orders";
import { store, stored } from "@/lib/storage";

const typeIcon = (order: Pick<QueueOrder, "fulfilment" | "note">): LucideIcon =>
  order.fulfilment === "delivery" ? Truck : splitCar(order.note).toCar ? Car : Store;

const primary: { value: QueueFilter["only"]; name: string }[] = [
  { value: "all", name: "الكل" },
  { value: "new", name: "جديد" },
  { value: "accepted", name: "قيد التحضير" },
  { value: "ready", name: "جاهز" },
  { value: "late", name: "متأخر" },
];
const ages = { "0": "كل المدد", "10": "أكثر من 10 د", "20": "أكثر من 20 د", "30": "أكثر من 30 د" };
const sorts = {
  stage: "حسب المرحلة",
  oldest: "الأقدم أولًا",
  newest: "الأحدث أولًا",
  waiting: "الأطول انتظارًا",
  urgent: "الأكثر إلحاحًا",
};

export function OrderQueue({
  orders,
  error,
  retry,
  ops,
  viewOnly,
  filter,
  setFilter,
  selected,
  split,
}: {
  orders: QueueOrder[] | undefined;
  error: unknown;
  retry: () => void;
  ops: Operations;
  viewOnly: boolean;
  filter: QueueFilter;
  setFilter: (filter: QueueFilter) => void;
  selected: string | null;
  split: boolean;
}) {
  // Filters and places need no second by second clock. The timers have their own.
  const now = useNow(5000);
  const change = (next: Partial<QueueFilter>) => setFilter({ ...filter, ...next });
  const all = orders ?? [];
  const sorted = queueOf(all, filter, now, ops).map((o) => o.id);

  // While someone is touching the list its rows stay where they are.
  const [touching, setTouching] = useState(false);
  const release = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touch = () => {
    setTouching(true);
    clearTimeout(release.current);
    release.current = setTimeout(() => setTouching(false), 3000);
  };
  useEffect(() => () => clearTimeout(release.current), []);
  const asked = JSON.stringify(filter);
  const [shown, setShown] = useState({ ids: sorted, asked });
  const ids = touching && shown.asked === asked ? keepPlaces(sorted, shown.ids) : sorted;
  if (ids.join() !== shown.ids.join() || asked !== shown.asked) setShown({ ids, asked });
  const list = ids.flatMap((id) => all.find((o) => o.id === id) ?? []);

  // Each number says what a press on that filter would show.
  const count = <K extends "only" | "type" | "pay" | "age">(key: K, value: QueueFilter[K]) =>
    queueOf(all, { ...filter, [key]: value }, now, ops).length;
  const named = <K extends "type" | "pay" | "age">(
    key: K,
    names: Record<QueueFilter[K] & string, string>,
  ) =>
    Object.fromEntries(
      Object.entries(names).map(([value, name]) => [
        value,
        `${name} (${count(key, value as QueueFilter[K])})`,
      ]),
    ) as typeof names;
  const open = all.filter((o) => !needsReview(o));
  const review = all.filter((o) => inFilter(o, "only", "review", now, ops)).length;
  const more =
    (["type", "pay", "age"] as const).filter((key) => filter[key] !== noFilter[key]).length +
    (filter.only === "review" ? 1 : 0);
  const filtered = more > 0 || filter.only !== "all" || filter.search.trim() !== "";

  const step = (event: KeyboardEvent<HTMLUListElement>) => {
    touch();
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const links = [...event.currentTarget.querySelectorAll<HTMLElement>("a[data-order]")];
    const at = links.findIndex((l) => l.closest("li")?.contains(document.activeElement));
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[event.key]!;
    event.preventDefault();
    links[to]?.focus();
  };

  return (
    <section
      aria-label="الطلبات المفتوحة"
      onPointerMove={touch}
      onPointerDown={touch}
      className={split ? "flex h-full min-h-0 flex-col" : "space-y-3"}
    >
      <div className={`space-y-2 ${split ? "px-4 pb-3 pt-4" : ""}`}>
        <div className="flex gap-2">
          <SearchInput
            label="رقم الطلب أو الجوال أو الاسم"
            value={filter.search}
            onChange={(event) => change({ search: event.target.value })}
            maxLength={40}
            className="min-w-0 flex-1"
          />
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={more || filter.sort !== "stage" ? "secondary" : "outline"}
                aria-label={more ? `فرز وترتيب، ${more} مفعّل` : "فرز وترتيب"}
                title="فرز وترتيب"
                className="h-11 px-3"
              >
                <ListFilter aria-hidden />
                {more > 0 && <span className="tabular-nums">{more}</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              dir="rtl"
              align="end"
              aria-label="فرز وترتيب"
              collisionPadding={12}
              className="grid w-[min(20rem,calc(100vw-1.5rem))] gap-3 p-4"
            >
              <Filter
                label="ترتيب الطلبات"
                options={sorts}
                value={filter.sort}
                pick={(sort) => change({ sort })}
              />
              <Filter
                label="طريقة الاستلام"
                options={named("type", { all: "كل الطرق", ...orderTypes })}
                value={filter.type}
                pick={(type) => change({ type })}
              />
              <Filter
                label="الدفع"
                options={named("pay", {
                  all: "كل حالات الدفع",
                  owed: "بانتظار التحصيل",
                  paid: "مدفوع",
                })}
                value={filter.pay}
                pick={(pay) => change({ pay })}
              />
              <Filter
                label="مدة الطلب في الفرع"
                options={named("age", ages)}
                value={filter.age}
                pick={(age) => change({ age })}
              />
              <Button
                variant={filter.only === "review" ? "secondary" : "outline"}
                aria-pressed={filter.only === "review"}
                className="h-11"
                onClick={() => change({ only: filter.only === "review" ? "all" : "review" })}
              >
                يحتاج مراجعة ({review})
              </Button>
            </PopoverContent>
          </Popover>
        </div>
        <Chips
          compact
          label="حالة الطلب"
          value={filter.only === "review" ? null : filter.only}
          pick={(only) => change({ only })}
          options={primary.map(({ value, name }) => {
            const found = count("only", value);
            // A filter must not hide that an order is waiting for an answer.
            return { value, name, count: found, urgent: value === "new" && found > 0 };
          })}
        />
        {filtered && (
          <p className="flex min-h-11 items-center justify-between gap-3 text-muted-foreground">
            <span className="tabular-nums">
              يظهر {list.length} من {open.length + (filter.only === "review" ? review : 0)}
            </span>
            <Button
              variant="ghost"
              className="text-brand"
              onClick={() => setFilter({ ...noFilter, sort: filter.sort })}
            >
              إظهار كل الطلبات
            </Button>
          </p>
        )}
      </div>
      <div
        data-scroll="queue"
        className={split ? "relative min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-0.5" : ""}
      >
        {!orders ? (
          <Status error={error} retry={retry} />
        ) : list.length === 0 ? (
          filtered ? (
            <EmptyState icon={ShoppingBag} title="لا توجد طلبات مطابقة" />
          ) : (
            <EmptyState icon={ShoppingBag} title="لا توجد طلبات مفتوحة">
              يظهر الطلب الجديد هنا فور وصوله، دون تحديث الصفحة.
            </EmptyState>
          )
        ) : (
          <ul aria-label="قائمة الطلبات" onKeyDown={step} className={`divide-y ${SURFACE}`}>
            {list.map((order) => (
              <OrderRow
                key={order.id}
                order={order}
                ops={ops}
                viewOnly={viewOnly}
                selected={order.id === selected}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function OrderRow({
  order,
  ops,
  viewOnly,
  selected,
}: {
  order: QueueOrder;
  ops: Operations;
  viewOnly: boolean;
  selected: boolean;
}) {
  const { toCar, note } = splitCar(order.note);
  const TypeIcon = typeIcon(order);
  const owed = isOwed(order);
  const pieces = order.items.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <li
      className={`relative space-y-1.5 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl ${
        selected ? "bg-brand-subtle ring-2 ring-inset ring-brand" : "hover:bg-muted/50"
      }`}
    >
      {/* The link covers the whole row. Only the button sits above it. */}
      <a
        href={`#order=${order.id}`}
        data-order={order.id}
        aria-current={selected ? "true" : undefined}
        aria-label={`الطلب ${order.order_no}، ${statusLabel(order)}، ${order.customer_name}`}
        className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 rounded-md after:absolute after:inset-0 after:rounded-[inherit]"
      >
        <span className="text-xl font-bold tabular-nums">{order.order_no}</span>
        <StatusBadge status={order.status as OrderStatus}>{statusLabel(order)}</StatusBadge>
        <span className="ms-auto">
          <StageTimer order={order} ops={ops} />
        </span>
      </a>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span className="font-semibold">{order.customer_name}</span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <TypeIcon aria-hidden className="size-4" />
          {typeName(order)}
        </span>
        <span className="ms-auto text-sm text-muted-foreground">
          منذ وصوله <TotalTime order={order} ops={ops} />
        </span>
      </p>
      <p className="line-clamp-2 text-muted-foreground">
        <span className="font-semibold text-foreground">عدد القطع {pieces}: </span>
        {order.items
          .map((l) => {
            const extra = [...l.choices, l.note].filter(Boolean).join("، ");
            return `${l.quantity}× ${l.name}${extra ? ` (${extra})` : ""}`;
          })
          .join("، ")}
      </p>
      {note && (
        <p className="flex items-start gap-2 font-semibold">
          <MessageSquareText aria-hidden className="mt-1 size-4 shrink-0" />
          <span className="line-clamp-2">ملاحظة: {note}</span>
        </p>
      )}
      {toCar && (
        <p className="flex items-center gap-2 font-bold text-brand">
          <Car aria-hidden className="size-5 shrink-0" />
          {toCar}
        </p>
      )}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-2 tabular-nums">
          <span className="text-lg font-bold">{formatSar(order.total)} ر.س</span>
          <span
            className={`inline-flex items-center gap-1.5 text-sm ${
              owed || needsReview(order) ? "font-bold text-money-owed" : "text-muted-foreground"
            }`}
          >
            {owed && <Banknote aria-hidden className="size-4" />}
            {paymentLabel(order)}
          </span>
        </p>
        {!viewOnly && <NextStep order={order} inList className="relative" />}
      </div>
    </li>
  );
}

const SHARE = { least: 32, most: 60, usual: 44 };

/** The queue's share of the two panes, in percent. Remembered on this device. */
export function useShare() {
  const [share, set] = useState(() => {
    const saved = Number(stored("queue-share"));
    return saved >= SHARE.least && saved <= SHARE.most ? saved : SHARE.usual;
  });
  return [
    share,
    (next: number) => {
      const safe = Math.round(Math.min(SHARE.most, Math.max(SHARE.least, next)));
      set(safe);
      store("queue-share", String(safe));
    },
  ] as const;
}

/** The thin line between the panes. Drag it, or use the arrows; a double click puts it back. */
export function Divider({ share, setShare }: { share: number; setShare: (share: number) => void }) {
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.parentElement!.getBoundingClientRect();
    // The queue is on the right.
    setShare(((box.right - event.clientX) / box.width) * 100);
  };
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="عرض قائمة الطلبات"
      aria-controls="order-queue"
      aria-valuenow={share}
      aria-valuemin={SHARE.least}
      aria-valuemax={SHARE.most}
      aria-valuetext={`${share}%`}
      title="اسحب لتغيير العرض"
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={drag}
      onDoubleClick={() => setShare(SHARE.usual)}
      onKeyDown={(event) => {
        const by = { ArrowLeft: 2, ArrowRight: -2 }[event.key];
        if (by) setShare(share + by);
        else if (event.key === "Home") setShare(SHARE.least);
        else if (event.key === "End") setShare(SHARE.most);
        else return;
        event.preventDefault();
      }}
      // One point wide to the eye, twelve to the hand.
      className="group relative z-10 -mx-1.5 w-3 shrink-0 cursor-col-resize touch-none rounded-sm print:hidden"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 start-1/2 w-px bg-border transition-colors group-hover:bg-ring"
      />
    </div>
  );
}
