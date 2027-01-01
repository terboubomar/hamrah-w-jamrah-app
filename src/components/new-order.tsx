import type { SupabaseClient } from "@supabase/supabase-js";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  CircleCheck,
  Clock,
  Copy,
  MessageSquare,
  Minus,
  Pause,
  Plus,
  RotateCcw,
  SearchX,
  ShoppingBag,
  Trash2,
  Utensils,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  Chips,
  ConfirmationDialog,
  DetailPanel,
  EmptyState,
  SearchInput,
  SectionHeader,
  Segments,
  Status,
  SURFACE,
} from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveFailed, useUnsavedWarning } from "@/hooks/use-panel";
import { supabase } from "@/integrations/supabase/client";
import { riyadh } from "@/lib/admin";
import {
  callMenuFn,
  createOrderFn,
  holdOrderFn,
  takeHeldOrderFn,
  textLinkFn,
} from "@/lib/cashier.functions";
import {
  choicesAgain,
  formatSar,
  HELD,
  latinDigits,
  LINK_MINUTES,
  linkText,
  normalizePhone,
  priceCart,
  type MenuItem,
  type OrderLine,
} from "@/lib/orders";

// The generated types know these tables only after Lovable applies database/schema.sql.
const db = supabase as unknown as SupabaseClient;

type Menu = Awaited<ReturnType<typeof callMenuFn>>;
type Line = { key: string; item: MenuItem; choiceIds: string[]; note: string; quantity: number };
type Draft = {
  key: string;
  phone: string;
  name: string;
  fulfilment: "pickup" | "delivery";
  address: string;
  note: string;
  pay: "link" | "pickup";
  lines: Line[];
  /** Taken from the held list, which no longer has it. This is the only copy. */
  resumed: boolean;
};
type Created = {
  orderNo: number;
  total: number;
  phone: string;
  paymentUrl: string | null;
  sms: "sent" | "failed" | "off";
};

type LinkOrder = { orderNo: number; total: number; phone: string; paymentUrl: string };

const blank = (): Draft => ({
  key: crypto.randomUUID(),
  phone: "",
  name: "",
  fulfilment: "pickup",
  address: "",
  note: "",
  pay: "link",
  lines: [],
  resumed: false,
});
const isBlank = (d: Draft) =>
  !d.resumed && !d.lines.length && ![d.phone, d.name, d.address, d.note].some((x) => x.trim());

const priceOf = ({ item, quantity, choiceIds }: Omit<Line, "key" | "note">) =>
  priceCart([{ itemId: item.id, quantity, choiceIds }], [item]).lines[0]!;
const subtotalOf = (d: Draft) => d.lines.reduce((sum, line) => sum + priceOf(line).total, 0);
const isMobile = (phone: string) => /^05\d{8}$/.test(phone);

/** What the branch needs before the order is sent or held. */
const missing = (d: Draft) =>
  !d.lines.length
    ? { at: "cart", text: "أضف صنفًا واحدًا على الأقل." }
    : !isMobile(normalizePhone(d.phone))
      ? { at: "phone", text: "اكتب رقم جوال صحيحًا، مثل 0501234567." }
      : !d.name.trim()
        ? { at: "name", text: "اكتب اسم العميل." }
        : d.fulfilment === "delivery" && d.address.trim().length < 5
          ? { at: "address", text: "اكتب الحي والشارع ورقم المبنى." }
          : null;

const payOf = (d: Draft) => (d.fulfilment === "delivery" ? "link" : d.pay);
const orderOf = (d: Draft) => ({
  name: d.name.trim(),
  phone: d.phone,
  fulfilment: d.fulfilment,
  ...(d.fulfilment === "delivery" && { address: d.address.trim() }),
  note: d.note.trim(),
  pay: payOf(d),
  items: d.lines.map((l) => ({
    itemId: l.item.id,
    quantity: l.quantity,
    choiceIds: l.choiceIds,
    note: l.note,
  })),
});
type Order = ReturnType<typeof orderOf>;

/** The same order sent twice keeps its id, so a second press cannot create a second order. */
async function once<T extends { ok: boolean }>(
  ids: Map<string, string>,
  name: string,
  order: Order,
  run: (requestId: string) => Promise<T>,
) {
  const body = name + JSON.stringify(order);
  const requestId = ids.get(body) ?? crypto.randomUUID();
  ids.set(body, requestId);
  const result = await run(requestId);
  if (result.ok) ids.delete(body);
  return result;
}

const problems: Record<string, string> = {
  store_closed: "الفرع أوقف استقبال الطلبات.",
  payment_unavailable: "رابط الدفع غير متاح الآن. اختر الدفع عند الاستلام.",
  delivery_unavailable: "التوصيل متوقف الآن.",
  item_unavailable: "نفد صنف من السلة. احذفه ثم أعد المحاولة.",
  invalid_choices: "تغيّرت خيارات أحد الأصناف. احذفه وأضفه من جديد.",
  too_many_attempts: "لهذا الجوال طلبات كثيرة لم تُدفع. حاول بعد ربع ساعة.",
};

/** Past lines on today's menu. Says which ones are gone. */
function linesAgain(past: OrderLine[], items: MenuItem[]): Line[] {
  const gone: string[] = [];
  const found = past.flatMap((line) => {
    const item = items.find((i) => i.id === line.item_id);
    const choiceIds = item && choicesAgain(line.choices, item);
    if (item && choiceIds)
      return {
        key: crypto.randomUUID(),
        item,
        choiceIds,
        note: line.note ?? "",
        quantity: line.quantity,
      };
    gone.push(line.name);
    return [];
  });
  if (gone.length) toast.error(`غير متوفر الآن: ${gone.join("، ")}.`);
  return found;
}

const MINUTE = 60_000;

const PHONE_ORDER = ["phone-order"];

/** An order the call center takes on the phone. */
export function NewOrder({ back }: { back: () => void }) {
  const [view, setView] = useState<"new" | "waiting">("new");
  const [draft, setDraft] = useState(blank);
  const [created, setCreated] = useState<Created | null>(null);
  const ids = useRef(new Map<string, string>());

  const unpaid = useQuery({
    // Starts with "orders", so the board's live updates refresh it too.
    queryKey: ["orders", "unpaid"],
    queryFn: async () => {
      const now = Date.now();
      const { data, error } = await db
        .from("orders")
        .select("order_no, customer_name, customer_phone, total, invoice_url, created_at")
        .eq("payment_status", "pending")
        .not("invoice_url", "is", null)
        .gte("created_at", new Date(now - LINK_MINUTES * MINUTE).toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map((o) => ({
        orderNo: o.order_no as number,
        name: o.customer_name as string,
        phone: o.customer_phone as string,
        total: o.total as number,
        paymentUrl: o.invoice_url as string,
        left: Math.ceil(LINK_MINUTES - (now - Date.parse(o.created_at as string)) / MINUTE),
      }));
    },
    refetchInterval: 15_000,
  });
  const held = useQuery({
    queryKey: ["orders", "held"],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select("id, customer_name, items, total, created_at")
        .eq("payment_status", "pending")
        .in("payment_id", Object.values(HELD))
        .order("created_at");
      if (error) throw error;
      return data as {
        id: string;
        customer_name: string;
        items: OrderLine[];
        total: number;
        created_at: string;
      }[];
    },
    refetchInterval: 15_000,
  });
  // Taking, holding or sending: the order is between this page and the server.
  const busy = useIsMutating({ mutationKey: PHONE_ORDER }) > 0;
  const unfinished = !created && !isBlank(draft);
  useUnsavedWarning(unfinished || busy, "طلب هاتفي غير مكتمل");
  const [asking, setAsking] = useState<"leave" | "clear" | null>(null);
  const [holdError, setHoldError] = useState<string | null>(null);
  const waiting = (held.data?.length ?? 0) + (unpaid.data?.length ?? 0);

  const client = useQueryClient();
  const loadMenu = useServerFn(callMenuFn);
  const take = useServerFn(takeHeldOrderFn);
  // shortcut: a taken order lives in this page until it is sent or held again. Closing the page asks first.
  const resume = useMutation({
    mutationKey: PHONE_ORDER,
    mutationFn: async (id: string) => {
      // The menu first: once taken, the order is no longer in the list.
      const { items } = await client.fetchQuery({
        queryKey: ["call-menu"],
        queryFn: () => loadMenu(),
      });
      const order = await take({ data: { id } });
      return (
        order && { ...blank(), ...order, resumed: true, lines: linesAgain(order.items, items) }
      );
    },
    onSuccess: (order) => {
      if (!order) {
        toast.error("أخذ هذا الطلب موظف آخر.");
        return;
      }
      setDraft(order);
      setHoldError(null);
      setCreated(null);
      setView("new");
    },
    onError: () => saveFailed("لم يُفتح الطلب. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["orders", "held"] }),
  });
  const open = (id: string) => {
    if (!unfinished) return resume.mutate(id);
    setView("new");
    toast.error("أرسل الطلب الحالي أو علّقه أولًا.");
  };
  const keep = useServerFn(holdOrderFn);
  const hold = useMutation({
    mutationKey: PHONE_ORDER,
    mutationFn: ({ order }: { order: Order; leave: boolean }) =>
      once(ids.current, "hold", order, (requestId) => keep({ data: { ...order, requestId } })),
    onSuccess: (result, { leave }) => {
      if (!result.ok) {
        setHoldError(problems[result.reason] ?? "لم يُعلّق الطلب. حاول مرة أخرى.");
        return;
      }
      setDraft(blank());
      setAsking(null);
      void client.invalidateQueries({ queryKey: ["orders", "held"] });
      toast.success("عُلّق الطلب. يجده كل الموظفين في المعلّقة.");
      if (leave) back();
    },
    onError: () => setHoldError("لم يُعلّق الطلب. تحقق من الإنترنت ثم حاول مرة أخرى."),
  });
  const holdNow = (leave: boolean) => {
    setHoldError(null);
    hold.mutate({ order: orderOf(draft), leave });
  };
  const clear = () => {
    setDraft(blank());
    setHoldError(null);
    toast("مُسح الطلب.", {
      // Never over an order that was started since.
      action: { label: "تراجع", onClick: () => setDraft((now) => (isBlank(now) ? draft : now)) },
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          className="px-2"
          disabled={busy}
          onClick={() => {
            if (!unfinished) return back();
            setHoldError(null);
            setAsking("leave");
          }}
        >
          <ArrowRight aria-hidden className="!size-5" />
          العودة للطلبات
        </Button>
        <Segments
          label="العرض"
          className="ms-auto w-full @xl:w-80"
          value={view}
          pick={setView}
          options={[
            { value: "new", name: "طلب جديد" },
            { value: "waiting", name: waiting ? `المعلّقة (${waiting})` : "المعلّقة" },
          ]}
        />
      </div>
      {view === "waiting" ? (
        <div className="max-w-3xl space-y-6">
          <Group
            title="طلبات معلّقة"
            empty={held.error ? "تعذّر التحميل. تحقق من الإنترنت." : "لا يوجد طلب معلّق"}
          >
            {held.data?.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-bold">
                    {d.customer_name}{" "}
                    <span className="font-normal text-muted-foreground">
                      {riyadh(d.created_at, {
                        day: "numeric",
                        month: "long",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    {d.items.map((l) => `${l.quantity}× ${l.name}`).join("، ")}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{formatSar(d.total)} ر.س</span>
                <Button
                  aria-label={`متابعة طلب ${d.customer_name}`}
                  disabled={resume.isPending}
                  onClick={() => open(d.id)}
                >
                  متابعة الطلب
                </Button>
              </li>
            ))}
          </Group>
          <Group
            title="روابط لم تُدفع بعد"
            empty={unpaid.error ? "تعذّر التحميل. تحقق من الإنترنت." : "لا يوجد رابط بانتظار الدفع"}
          >
            {unpaid.data?.map((o) => (
              <li key={o.orderNo} className="space-y-3 px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <p className="font-bold">
                    <span className="tabular-nums">{o.orderNo}</span> {o.name}
                  </p>
                  <p className="text-muted-foreground">ينتهي خلال {o.left} د</p>
                  <span className="ms-auto font-semibold tabular-nums">
                    {formatSar(o.total)} ر.س
                  </span>
                </div>
                <SendLink order={o} />
              </li>
            ))}
          </Group>
        </div>
      ) : created ? (
        <Done
          order={created}
          next={() => {
            setCreated(null);
            setDraft(blank());
          }}
        />
      ) : (
        <OrderForm
          key={draft.key}
          draft={draft}
          edit={(next) => {
            setHoldError(null);
            setDraft((now) => ({ ...now, ...next }));
          }}
          ids={ids.current}
          hold={() => holdNow(false)}
          holding={hold.isPending}
          // The question shows it while it is open.
          holdError={asking ? null : holdError}
          clear={() => (draft.resumed ? setAsking("clear") : clear())}
          done={setCreated}
        />
      )}
      <ConfirmationDialog
        open={asking === "leave"}
        // Held or not is known only when the server answers.
        setOpen={(open) => !open && !hold.isPending && setAsking(null)}
        title="لديك طلب غير مكتمل"
        description="هل تريد الاحتفاظ بالطلب قبل المغادرة؟"
        cancel="متابعة التعديل"
        confirm="تجاهل الطلب"
        onConfirm={back}
        busy={hold.isPending}
        more={
          !missing(draft) && (
            <Button loading={hold.isPending} onClick={() => holdNow(true)}>
              تعليق الطلب
            </Button>
          )
        }
      >
        {draft.resumed && <p>هذا طلب كان معلّقًا. إن تجاهلته يُحذف نهائيًا.</p>}
        {missing(draft) && (
          <p className="text-muted-foreground">لتعليق الطلب: {missing(draft)?.text}</p>
        )}
        {holdError && <Problem text={holdError} />}
      </ConfirmationDialog>
      <ConfirmationDialog
        open={asking === "clear"}
        setOpen={(open) => !open && setAsking(null)}
        title="حذف هذا الطلب؟"
        description="كان هذا الطلب معلّقًا، ولا توجد نسخة أخرى منه."
        cancel="متابعة التعديل"
        confirm="حذف الطلب"
        onConfirm={clear}
      />
    </div>
  );
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReactNode }) {
  const filled = Array.isArray(children) && children.length > 0;
  return (
    <section aria-label={title}>
      <SectionHeader title={title} />
      {filled ? (
        <ul className={`divide-y ${SURFACE}`}>{children}</ul>
      ) : (
        <EmptyState icon={Clock} title={empty} />
      )}
    </section>
  );
}

function OrderForm({
  draft,
  edit: update,
  ids,
  hold,
  holding,
  holdError,
  clear,
  done,
}: {
  draft: Draft;
  edit: (next: Partial<Draft>) => void;
  ids: Map<string, string>;
  hold: () => void;
  holding: boolean;
  holdError: string | null;
  clear: () => void;
  done: (order: Created) => void;
}) {
  const loadMenu = useServerFn(callMenuFn);
  const create = useServerFn(createOrderFn);
  const menu = useQuery({
    queryKey: ["call-menu"],
    queryFn: () => loadMenu(),
    refetchInterval: 30_000,
  });
  const [sheet, setSheet] = useState<{ item: MenuItem; line?: Line } | null>(null);
  const [error, setError] = useState<{ at: string; text: string } | null>(null);
  const edit = (next: Partial<Draft>) => {
    setError(null);
    update(next);
  };
  const { lines } = draft;
  const delivery = draft.fulfilment === "delivery";
  const pay = payOf(draft);

  const save = useMutation({
    mutationKey: PHONE_ORDER,
    mutationFn: (order: Order) =>
      once(ids, "send", order, (requestId) => create({ data: { ...order, requestId } })),
    onSuccess: (result, order) =>
      result.ok
        ? done({ ...result, total, phone: normalizePhone(order.phone) })
        : setError({
            at: "send",
            text: problems[result.reason] ?? "لم يُنشأ الطلب. حاول مرة أخرى.",
          }),
    onError: () =>
      setError({ at: "send", text: "لم يُنشأ الطلب. تحقق من الإنترنت ثم حاول مرة أخرى." }),
  });

  if (!menu.data) return <Status error={menu.error} retry={() => void menu.refetch()} />;
  const { items, settings, paymentReady } = menu.data;
  const fee = delivery ? settings.delivery_fee : 0;
  const total = subtotalOf(draft) + fee;
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  const change = (key: string, quantity: number) =>
    edit({
      lines: lines
        .map((l) => (l.key === key ? { ...l, quantity } : l))
        .filter((l) => l.quantity > 0),
    });
  const put = (next: Omit<Line, "key">, replaces?: string) => {
    if (replaces)
      return edit({ lines: lines.map((l) => (l.key === replaces ? { ...next, key: l.key } : l)) });
    const same = lines.find(
      (l) =>
        l.item.id === next.item.id &&
        l.note === next.note &&
        l.choiceIds.join() === next.choiceIds.join(),
    );
    if (same) change(same.key, Math.min(20, same.quantity + next.quantity));
    else edit({ lines: [...lines, { ...next, key: crypto.randomUUID() }] });
  };
  const again = (past: OrderLine[]) => edit({ lines: [...lines, ...linesAgain(past, items)] });
  const busy = save.isPending || holding;

  function check(run: () => void) {
    const wrong = missing(draft);
    setError(wrong);
    if (wrong) return document.getElementById(`call-${wrong.at}`)?.focus();
    run();
  }

  return (
    <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <Caller draft={draft} edit={edit} error={error} settings={settings} again={again} />
        <Products menu={menu.data} lines={lines} choose={(item) => setSheet({ item })} put={put} />
        {count > 0 && (
          <Button
            size="lg"
            className="sticky bottom-24 w-full shadow-float md:bottom-5 @4xl:hidden"
            // Not a link: the address holds the open page.
            onClick={() => {
              const cart = document.getElementById("call-cart");
              cart?.scrollIntoView();
              cart?.focus({ preventScroll: true });
            }}
          >
            <ShoppingBag aria-hidden />
            السلة ({count})<span className="ms-auto tabular-nums">{formatSar(total)} ر.س</span>
          </Button>
        )}
      </div>

      <section
        id="call-cart"
        tabIndex={-1}
        aria-label="السلة"
        className={`flex scroll-mt-4 flex-col outline-none @4xl:sticky @4xl:top-23 @4xl:max-h-[calc(100dvh-7rem)] ${SURFACE}`}
      >
        <div className="flex min-h-14 items-center justify-between ps-4 pe-2">
          <h2 className="text-xl font-bold">السلة</h2>
          {!isBlank(draft) && (
            <Button
              variant="ghost"
              className="h-11 text-destructive hover:text-destructive"
              disabled={busy}
              onClick={clear}
            >
              مسح الطلب
            </Button>
          )}
        </div>
        {lines.length === 0 ? (
          <div className="grid justify-items-center gap-2 px-4 pb-8 pt-4 text-center text-muted-foreground">
            <ShoppingBag aria-hidden className="size-8" strokeWidth={1.5} />
            اضغط على صنف لإضافته
          </div>
        ) : (
          <ul className="min-h-24 divide-y overflow-y-auto px-4">
            {lines.map((line) => {
              const priced = priceOf(line);
              const gone = !items.some((i) => i.id === line.item.id);
              return (
                <li key={line.key} className="flex items-center gap-2 py-2">
                  <button
                    type="button"
                    aria-label={`تعديل ${line.item.name}`}
                    className="min-h-11 min-w-0 flex-1 rounded-md text-start"
                    onClick={() => setSheet({ item: line.item, line })}
                  >
                    <span className="block font-semibold">{line.item.name}</span>
                    {[...priced.choices, line.note].filter(Boolean).length > 0 && (
                      <span className="block text-sm text-muted-foreground">
                        {[...priced.choices, line.note].filter(Boolean).join("، ")}
                      </span>
                    )}
                    {gone ? (
                      <span className="block text-sm font-semibold text-destructive">
                        نفد الآن. احذفه.
                      </span>
                    ) : (
                      <span className="block text-sm tabular-nums">
                        {formatSar(priced.total)} ر.س
                      </span>
                    )}
                  </button>
                  <Stepper
                    name={line.item.name}
                    value={line.quantity}
                    set={(quantity) => change(line.key, quantity)}
                    removes
                  />
                </li>
              );
            })}
          </ul>
        )}
        <div className="space-y-4 border-t p-4">
          <Segments
            label="الدفع"
            showLabel
            value={pay}
            pick={(next) => edit({ pay: next })}
            options={[
              { value: "link", name: "رابط دفع", off: !paymentReady },
              { value: "pickup", name: "عند الاستلام", off: delivery },
            ]}
          />
          <dl className="space-y-1 tabular-nums">
            {fee > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <dt>رسوم التوصيل</dt>
                <dd>{formatSar(fee)} ر.س</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between">
              <dt className="font-semibold">الإجمالي</dt>
              <dd className="text-3xl font-bold">{formatSar(total)} ر.س</dd>
            </div>
          </dl>
          {(error?.at === "send" || error?.at === "cart") && <Problem text={error.text} />}
          {holdError && <Problem text={holdError} />}
          {!settings.is_open && <Problem text="الفرع أوقف استقبال الطلبات الآن." />}
          <div className="flex gap-2">
            <Button
              size="lg"
              className="flex-1"
              disabled={busy || !settings.is_open}
              loading={save.isPending}
              onClick={() => check(() => save.mutate(orderOf(draft)))}
            >
              {pay === "link" ? "إنشاء رابط الدفع" : "إرسال للفرع"}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={busy || isBlank(draft)}
              loading={holding}
              onClick={() => check(hold)}
            >
              <Pause aria-hidden className="size-4" />
              تعليق
            </Button>
          </div>
        </div>
      </section>

      {sheet && (
        <ItemSheet
          {...sheet}
          close={() => setSheet(null)}
          save={(next) => {
            put(next, sheet.line?.key);
            setSheet(null);
          }}
        />
      )}
    </div>
  );
}

const Problem = ({ text, id }: { text: string; id?: string }) => (
  <p role="alert" id={id} className="text-sm font-semibold text-destructive">
    {text}
  </p>
);

/** Who is calling and where the order goes. A known number fills in the rest. */
function Caller({
  draft,
  edit,
  error,
  settings,
  again,
}: {
  draft: Draft;
  edit: (next: Partial<Draft>) => void;
  error: { at: string; text: string } | null;
  settings: Menu["settings"];
  again: (lines: OrderLine[]) => void;
}) {
  const phone = normalizePhone(draft.phone);
  const past = useQuery({
    queryKey: ["caller", phone],
    queryFn: async () => {
      const { data, error, count } = await db
        .from("orders")
        .select("customer_name, delivery_address, items, paid_at", { count: "exact" })
        .eq("customer_phone", phone)
        .neq("payment_status", "pending")
        .order("paid_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      const last = data[0];
      if (!last) return null;
      return {
        name: last.customer_name as string,
        items: last.items as OrderLine[],
        at: last.paid_at as string,
        address: (data.find((o) => o.delivery_address)?.delivery_address ?? "") as string,
        count: count ?? data.length,
      };
    },
    enabled: isMobile(phone),
  });
  const known = isMobile(phone) ? past.data : null;
  useEffect(() => {
    if (!known) return;
    edit({
      ...(!draft.name && { name: known.name }),
      ...(!draft.address && { address: known.address }),
    });
    // Only when the customer is found. Later the agent's own words stay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);

  const field = (at: string) => ({
    id: `call-${at}`,
    "aria-invalid": error?.at === at,
    "aria-describedby": error?.at === at ? `call-${at}-error` : undefined,
  });
  const problem = (at: string) =>
    error?.at === at && <Problem id={`call-${at}-error`} text={error.text} />;

  return (
    <section aria-label="العميل" className={`grid gap-4 p-5 @xl:grid-cols-2 ${SURFACE}`}>
      <div className="space-y-2">
        <Label htmlFor="call-phone">جوال العميل</Label>
        <Input
          {...field("phone")}
          type="tel"
          dir="ltr"
          autoFocus
          autoComplete="off"
          maxLength={20}
          placeholder="05xxxxxxxx"
          value={draft.phone}
          onChange={(event) =>
            edit({
              phone: latinDigits(event.target.value),
              // What the last number filled in belongs to someone else.
              ...(known && draft.name === known.name && { name: "" }),
              ...(known && draft.address === known.address && { address: "" }),
            })
          }
          className="text-lg tabular-nums"
        />
        {problem("phone")}
      </div>
      <div className="space-y-2">
        <Label htmlFor="call-name">اسم العميل</Label>
        <Input
          {...field("name")}
          autoComplete="off"
          maxLength={60}
          value={draft.name}
          onChange={(event) => edit({ name: event.target.value })}
        />
        {problem("name")}
      </div>
      {known && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-muted px-4 py-3 @xl:col-span-2">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-semibold">
              عميل سابق، عدد طلباته {known.count}، آخرها{" "}
              {riyadh(known.at, { day: "numeric", month: "long" })}
            </p>
            <p className="text-muted-foreground">
              {known.items.map((l) => `${l.quantity}× ${l.name}`).join("، ")}
            </p>
          </div>
          <Button variant="outline" className="bg-card" onClick={() => again(known.items)}>
            <RotateCcw aria-hidden className="size-4" />
            كرر آخر طلب
          </Button>
        </div>
      )}
      <Segments
        label="طريقة الاستلام"
        showLabel
        value={draft.fulfilment}
        pick={(fulfilment) => edit({ fulfilment })}
        options={[
          { value: "pickup", name: "من الفرع" },
          { value: "delivery", name: "توصيل", off: !settings.delivery_enabled },
        ]}
      />
      <div className="space-y-2">
        <Label htmlFor="call-note">ملاحظة على الطلب (اختياري)</Label>
        <Input
          id="call-note"
          maxLength={300}
          autoComplete="off"
          value={draft.note}
          onChange={(event) => edit({ note: event.target.value })}
        />
      </div>
      {draft.fulfilment === "delivery" && (
        <div className="space-y-2 @xl:col-span-2">
          <Label htmlFor="call-address">عنوان التوصيل</Label>
          <Textarea
            {...field("address")}
            maxLength={300}
            placeholder="الحي والشارع ورقم المبنى"
            value={draft.address}
            onChange={(event) => edit({ address: event.target.value })}
          />
          {problem("address")}
          <p className="text-sm text-muted-foreground">طلب التوصيل يُدفع بالرابط فقط.</p>
        </div>
      )}
    </section>
  );
}

function Products({
  menu,
  lines,
  choose,
  put,
}: {
  menu: Menu;
  lines: Line[];
  choose: (item: MenuItem) => void;
  put: (line: Omit<Line, "key">) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const wanted = search.trim();
  const groups = menu.categories
    // A search looks everywhere, whichever section was open.
    .filter((c) => wanted || !category || c.id === category)
    .map((c) => ({
      ...c,
      items: menu.items.filter((i) => i.category_id === c.id && i.name.includes(wanted)),
    }))
    .filter((c) => c.items.length);
  return (
    <section aria-label="المنيو" className="space-y-4">
      <SearchInput
        label="ابحث عن صنف"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <Chips
        label="الفئات"
        value={wanted ? null : category}
        pick={(id) => {
          setCategory(id);
          setSearch("");
        }}
        options={[{ id: "", name: "الكل" }, ...menu.categories].map((c) => ({
          value: c.id,
          name: c.name,
        }))}
      />
      {!groups.length && <EmptyState icon={SearchX} title="لا يوجد صنف بهذا الاسم" />}
      {groups.map((group) => (
        <div key={group.id}>
          <SectionHeader title={group.name} />
          <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @6xl:grid-cols-4">
            {group.items.map((item) => {
              const inCart = lines
                .filter((l) => l.item.id === item.id)
                .reduce((sum, l) => sum + l.quantity, 0);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-label={`إضافة ${item.name}، ${formatSar(item.price)} ر.س${inCart ? `، في السلة ${inCart}` : ""}`}
                    onClick={() =>
                      item.options.length
                        ? choose(item)
                        : put({ item, choiceIds: [], note: "", quantity: 1 })
                    }
                    className={`relative flex h-full w-full cursor-pointer flex-col overflow-hidden text-start transition-transform active:scale-[0.97] ${SURFACE}`}
                  >
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt=""
                        loading="lazy"
                        className="aspect-[4/3] w-full bg-muted object-cover"
                      />
                    ) : (
                      <span className="grid aspect-[4/3] w-full place-content-center bg-muted">
                        <Utensils aria-hidden className="size-7 text-muted-foreground" />
                      </span>
                    )}
                    <span className="flex flex-1 flex-col justify-between gap-1 p-3">
                      <span className="font-semibold leading-snug">{item.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatSar(item.price)} ر.س
                      </span>
                    </span>
                    {inCart > 0 && (
                      <span className="absolute end-2 top-2 min-w-7 rounded-full bg-primary px-2 text-center font-bold leading-7 tabular-nums text-primary-foreground">
                        {inCart}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Stepper({
  name,
  value,
  set,
  removes = false,
}: {
  name: string;
  value: number;
  set: (value: number) => void;
  removes?: boolean;
}) {
  const last = value === 1;
  return (
    <div className="flex shrink-0 items-center rounded-lg bg-muted">
      <Button
        variant="ghost"
        size="icon"
        type="button"
        aria-label={last && removes ? `حذف ${name}` : `إنقاص ${name}`}
        disabled={last && !removes}
        onClick={() => set(value - 1)}
      >
        {last && removes ? (
          <Trash2 aria-hidden className="size-4 text-destructive" />
        ) : (
          <Minus aria-hidden className="size-4" />
        )}
      </Button>
      <span className="w-6 text-center font-bold tabular-nums">{value}</span>
      <Button
        variant="ghost"
        size="icon"
        type="button"
        aria-label={`زيادة ${name}`}
        disabled={value >= 20}
        onClick={() => set(value + 1)}
      >
        <Plus aria-hidden className="size-4" />
      </Button>
    </div>
  );
}

/** Choices, note and quantity of one item, when it is added and when its cart line is pressed. */
function ItemSheet({
  item,
  line,
  close,
  save,
}: {
  item: MenuItem;
  line?: Line;
  close: () => void;
  save: (line: Omit<Line, "key">) => void;
}) {
  const [picked, setPicked] = useState(line?.choiceIds ?? []);
  const [note, setNote] = useState(line?.note ?? "");
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);
  const of = (option: string) => picked.filter((id) => id.startsWith(`${option}:`));
  const complete = item.options.every((o) => of(o.id).length >= o.min);
  // In the menu's order, so the same choices always make the same line.
  const choiceIds = item.options.flatMap((o) =>
    o.choices.map((c) => `${o.id}:${c.id}`).filter((id) => picked.includes(id)),
  );
  return (
    <DetailPanel
      title={item.name}
      description={item.description ?? `${formatSar(item.price)} ر.س`}
      close={close}
      dirty={quantity !== (line?.quantity ?? 1) || picked.join() !== (line?.choiceIds ?? []).join()}
      onSubmit={() => complete && save({ item, choiceIds, note: note.trim(), quantity })}
      footer={() => (
        <>
          <Stepper name="الكمية" value={quantity} set={setQuantity} />
          <Button type="submit" size="lg" className="flex-1" disabled={!complete}>
            {!complete
              ? "اختر أولًا"
              : `${line ? "حفظ" : "إضافة"}، ${formatSar(priceOf({ item, choiceIds, quantity }).total)} ر.س`}
          </Button>
        </>
      )}
    >
      {item.options.map((option) => (
        <fieldset key={option.id}>
          <legend className="mb-2 font-semibold">{option.name}</legend>
          <div className="grid grid-cols-2 gap-2">
            {option.choices.map((choice) => {
              const id = `${option.id}:${choice.id}`;
              const on = picked.includes(id);
              const full = option.max > 1 && of(option.id).length >= option.max;
              const others =
                option.max > 1 ? picked : picked.filter((p) => !of(option.id).includes(p));
              return (
                <button
                  key={choice.id}
                  type="button"
                  aria-pressed={on}
                  disabled={full && !on}
                  onClick={() => setPicked(on ? picked.filter((p) => p !== id) : [...others, id])}
                  className={`min-h-12 rounded-lg px-3 font-semibold transition-colors duration-150 disabled:text-muted-foreground ${
                    on ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-accent"
                  }`}
                >
                  {choice.name}
                  {choice.price > 0 && ` (+${formatSar(choice.price)})`}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="space-y-2">
        <Label htmlFor="item-note">ملاحظة للمطبخ (اختياري)</Label>
        <Input
          id="item-note"
          placeholder="مثل بدون بصل"
          maxLength={140}
          autoComplete="off"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </DetailPanel>
  );
}

/** Sends the payment link by SMS, from our sender when it is set up, or from this device's Messages app. */
function SendLink({ order, again }: { order: LinkOrder; again?: boolean }) {
  const loadMenu = useServerFn(callMenuFn);
  const text = useServerFn(textLinkFn);
  // Sign-in by SMS and these links use the same sender.
  const ready = useQuery({ queryKey: ["call-menu"], queryFn: () => loadMenu() }).data?.signIn;
  const send = useMutation({
    mutationFn: () => text({ data: { orderNo: order.orderNo } }),
    onSuccess: (sms) =>
      sms === "sent"
        ? toast.success(`أُرسل الرابط إلى ${order.phone}.`)
        : toast.error("لم تُرسل الرسالة. انسخ الرابط وأرسله."),
    onError: () => saveFailed("لم تُرسل الرسالة. انسخ الرابط وأرسله."),
  });
  return (
    <div className="flex flex-wrap gap-2">
      {ready ? (
        <Button className="flex-1" loading={send.isPending} onClick={() => send.mutate()}>
          <MessageSquare aria-hidden className="size-5" />
          {again ? "إعادة إرسال SMS" : "إرسال برسالة SMS"}
        </Button>
      ) : (
        <Button asChild className="flex-1">
          <a href={`sms:+966${order.phone.slice(1)}?&body=${encodeURIComponent(linkText(order))}`}>
            <MessageSquare aria-hidden className="size-5" />
            إرسال برسالة SMS
          </a>
        </Button>
      )}
      <Button
        variant="outline"
        className="flex-1"
        onClick={() =>
          void navigator.clipboard.writeText(order.paymentUrl).then(
            () => toast.success("نُسخ الرابط."),
            () => toast.error("لم يُنسخ الرابط. أرسله برسالة."),
          )
        }
      >
        <Copy aria-hidden className="size-4" />
        نسخ الرابط
      </Button>
    </div>
  );
}

function Done({ order, next }: { order: Created; next: () => void }) {
  const [since] = useState(Date.now);
  const { paymentUrl } = order;
  const payment = useQuery({
    queryKey: ["orders", "payment", order.orderNo],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select("payment_status")
        .eq("order_no", order.orderNo)
        .single();
      if (error) throw error;
      return {
        paid: data.payment_status !== "pending",
        late: Date.now() - since > LINK_MINUTES * MINUTE,
      };
    },
    enabled: paymentUrl !== null,
    refetchInterval: (query) => (query.state.data?.paid ? false : 5_000),
  });
  const sent = !paymentUrl || payment.data?.paid;
  const late = payment.data?.late;
  const Icon = sent ? CircleCheck : Clock;
  return (
    <section className="mx-auto max-w-md space-y-5 rounded-xl bg-card p-6 text-center shadow-card">
      <Icon
        aria-hidden
        strokeWidth={1.5}
        className={`mx-auto size-14 ${sent ? "text-success" : "text-muted-foreground"}`}
      />
      <div>
        <h2 className="text-2xl font-bold tabular-nums">طلب رقم {order.orderNo}</h2>
        <p role="status" className="mt-1 text-lg">
          {!paymentUrl
            ? `وصل للفرع. يدفع العميل ${formatSar(order.total)} ر.س عند الاستلام.`
            : sent
              ? "دفع العميل، ووصل الطلب للفرع."
              : late
                ? "انتهت مهلة الرابط ولم يُدفع. أنشئ الطلب من جديد."
                : `بانتظار دفع ${formatSar(order.total)} ر.س`}
        </p>
      </div>
      {paymentUrl && !sent && !late && (
        <>
          <p className="text-muted-foreground">
            {order.sms === "sent"
              ? `أُرسل الرابط برسالة إلى ${order.phone}.`
              : order.sms === "failed"
                ? "لم تُرسل الرسالة. أعد إرسالها أو انسخ الرابط."
                : "أرسل الرابط للعميل."}{" "}
            يعمل {LINK_MINUTES} دقيقة، ويصل الطلب للفرع بعد الدفع. إن بدأت طلبًا آخر، تجد الرابط في
            المعلّقة.
          </p>
          <SendLink order={{ ...order, paymentUrl }} again={order.sms === "sent"} />
        </>
      )}
      <Button variant={sent ? "default" : "ghost"} onClick={next}>
        <Plus aria-hidden className="size-5" />
        طلب جديد
      </Button>
    </section>
  );
}
