import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CircleCheck, Clock, Copy, MessageCircle, Minus, Plus } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Status } from "@/components/admin";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { callMenuFn, createOrderFn } from "@/lib/cashier.functions";
import { formatSar, normalizePhone, priceCart, type MenuItem } from "@/lib/orders";

// The generated types know these tables only after Lovable applies database/schema.sql.
const db = supabase as unknown as SupabaseClient;

type Line = { key: number; item: MenuItem; choiceIds: string[]; note: string; quantity: number };
type Created = { orderNo: number; paymentUrl: string | null; total: number; phone: string };

const problems: Record<string, string> = {
  store_closed: "الفرع أوقف استقبال الطلبات.",
  payment_unavailable: "رابط الدفع غير متاح الآن. اختر الدفع عند الاستلام.",
  delivery_unavailable: "التوصيل متوقف الآن.",
  item_unavailable: "نفد صنف من الطلب. احذفه ثم أعد المحاولة.",
  invalid_choices: "تغيّرت خيارات أحد الأصناف. احذفه وأضفه من جديد.",
  too_many_attempts: "لهذا الجوال طلبات كثيرة لم تُدفع. حاول بعد ربع ساعة.",
};

/** An order the call center takes on the phone. */
export function NewOrder({ back }: { back: () => void }) {
  const [round, setRound] = useState(0);
  const [created, setCreated] = useState<Created | null>(null);
  return (
    <div className="space-y-4">
      <Button variant="ghost" className="h-11 px-2" onClick={back}>
        <ArrowRight aria-hidden className="size-5" />
        العودة للطلبات
      </Button>
      {created ? (
        <Done
          order={created}
          next={() => {
            setCreated(null);
            setRound(round + 1);
          }}
        />
      ) : (
        <OrderForm key={round} done={setCreated} />
      )}
    </div>
  );
}

function OrderForm({ done }: { done: (order: Created) => void }) {
  const loadMenu = useServerFn(callMenuFn);
  const create = useServerFn(createOrderFn);
  const menu = useQuery({
    queryKey: ["call-menu"],
    queryFn: () => loadMenu(),
    refetchInterval: 30_000,
  });
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [choosing, setChoosing] = useState<MenuItem | null>(null);
  const [fulfilment, setFulfilment] = useState<"pickup" | "delivery">("pickup");
  const [pay, setPay] = useState<"link" | "pickup">("link");
  const [error, setError] = useState("");
  const nextKey = useRef(0);
  // The same order sent twice keeps its id, so a second press cannot create a second order.
  const sent = useRef({ body: "", id: "" });

  const save = useMutation({
    mutationFn: (order: Omit<Parameters<typeof create>[0]["data"], "requestId">) => {
      const body = JSON.stringify(order);
      if (sent.current.body !== body) sent.current = { body, id: crypto.randomUUID() };
      return create({ data: { ...order, requestId: sent.current.id } });
    },
    onSuccess: (result, order) =>
      result.ok
        ? done({ ...result, total, phone: normalizePhone(order.phone) })
        : setError(problems[result.reason] ?? "لم يُنشأ الطلب. حاول مرة أخرى."),
    onError: () => setError("لم يُنشأ الطلب. تحقق من الإنترنت ثم حاول مرة أخرى."),
  });

  if (!menu.data) return <Status error={menu.error} retry={() => void menu.refetch()} />;
  const { categories, items, settings, paymentReady } = menu.data;

  const delivery = fulfilment === "delivery";
  const payment = delivery ? "link" : pay;
  const priceOf = (line: Line) =>
    priceCart(
      [{ itemId: line.item.id, quantity: line.quantity, choiceIds: line.choiceIds }],
      [line.item],
    );
  const subtotal = lines.reduce((sum, line) => sum + priceOf(line).subtotal, 0);
  const fee = delivery ? settings.delivery_fee : 0;
  const total = subtotal + fee;
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  const add = (item: MenuItem, choiceIds: string[] = []) => {
    const same = lines.find(
      (l) => l.item.id === item.id && !l.note && l.choiceIds.join() === choiceIds.join(),
    );
    if (same) change(same.key, { quantity: Math.min(20, same.quantity + 1) });
    else setLines([...lines, { key: nextKey.current++, item, choiceIds, note: "", quantity: 1 }]);
  };
  const change = (key: number, next: Partial<Line>) =>
    setLines(
      lines.map((l) => (l.key === key ? { ...l, ...next } : l)).filter((l) => l.quantity > 0),
    );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    if (!lines.length) return setError("أضف صنفًا واحدًا على الأقل.");
    if (!/^05\d{8}$/.test(normalizePhone(text("phone"))))
      return setError("اكتب رقم جوال صحيحًا، مثل 0501234567.");
    setError("");
    save.mutate({
      name: text("name"),
      phone: text("phone"),
      fulfilment,
      ...(delivery && { address: text("address") }),
      note: text("note"),
      pay: payment,
      items: lines.map((l) => ({
        itemId: l.item.id,
        quantity: l.quantity,
        choiceIds: l.choiceIds,
        note: l.note,
      })),
    });
  }

  const found = items.filter((i) => i.name.includes(search.trim()));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <section aria-label="المنيو" className="space-y-4">
        <Input
          type="search"
          aria-label="ابحث عن صنف"
          placeholder="ابحث عن صنف"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="h-11 bg-card"
        />
        {!found.length && (
          <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
            لا يوجد صنف بهذا الاسم
          </p>
        )}
        {categories.map((category) => {
          const list = found.filter((i) => i.category_id === category.id);
          return (
            list.length > 0 && (
              <div key={category.id}>
                <h2 className="mb-2 text-lg font-bold">{category.name}</h2>
                <ul className="divide-y rounded-xl bg-card">
                  {list.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-4 py-2">
                      <span className="min-w-0 flex-1 font-semibold">{item.name}</span>
                      <span className="tabular-nums">{formatSar(item.price)} ر.س</span>
                      <Button
                        variant="outline"
                        className="h-11"
                        aria-label={`إضافة ${item.name}`}
                        onClick={() => (item.options.length ? setChoosing(item) : add(item))}
                      >
                        <Plus aria-hidden className="size-4" />
                        إضافة
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )
          );
        })}
        {count > 0 && (
          <Button asChild className="sticky bottom-24 h-12 w-full text-base lg:hidden">
            <a href="#call-order">
              إكمال الطلب، {count} {count > 10 || count === 1 ? "صنف" : "أصناف"}
            </a>
          </Button>
        )}
      </section>

      <form
        id="call-order"
        onSubmit={submit}
        aria-label="الطلب"
        className="scroll-mt-4 space-y-5 rounded-xl bg-card p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
      >
        {!settings.is_open && (
          <p role="alert" className="font-semibold text-destructive">
            الفرع أوقف استقبال الطلبات، فلا يمكن إنشاء طلب الآن.
          </p>
        )}
        {lines.length === 0 ? (
          <p className="text-muted-foreground">لم تُضف أي صنف بعد.</p>
        ) : (
          <ul className="divide-y">
            {lines.map((line) => {
              const priced = priceOf(line).lines[0]!;
              const gone = !items.some((i) => i.id === line.item.id);
              return (
                <li key={line.key} className="space-y-2 py-3 first:pt-0">
                  <div className="flex gap-3">
                    <p className="min-w-0 flex-1 font-semibold">
                      {line.item.name}
                      {priced.choices.length > 0 && (
                        <span className="block font-normal text-muted-foreground">
                          {priced.choices.join("، ")}
                        </span>
                      )}
                      {gone && <span className="block text-destructive">نفد الآن. احذفه.</span>}
                    </p>
                    <span className="tabular-nums">{formatSar(priced.total)} ر.س</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-11 shrink-0"
                      aria-label={
                        line.quantity === 1 ? `حذف ${line.item.name}` : `إنقاص ${line.item.name}`
                      }
                      onClick={() => change(line.key, { quantity: line.quantity - 1 })}
                    >
                      <Minus aria-hidden className="size-4" />
                    </Button>
                    <span className="w-8 text-center font-bold tabular-nums">{line.quantity}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-11 shrink-0"
                      aria-label={`زيادة ${line.item.name}`}
                      disabled={line.quantity >= 20}
                      onClick={() => change(line.key, { quantity: line.quantity + 1 })}
                    >
                      <Plus aria-hidden className="size-4" />
                    </Button>
                    <Input
                      aria-label={`ملاحظة على ${line.item.name}`}
                      placeholder="ملاحظة، مثل بدون بصل"
                      maxLength={140}
                      value={line.note}
                      onChange={(event) => change(line.key, { note: event.target.value })}
                      className="ms-2 h-11"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="call-phone">جوال العميل</Label>
            <Input
              id="call-phone"
              name="phone"
              type="tel"
              dir="ltr"
              required
              autoComplete="off"
              className="h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="call-name">اسم العميل</Label>
            <Input
              id="call-name"
              name="name"
              required
              maxLength={60}
              autoComplete="off"
              className="h-11"
            />
          </div>
        </div>
        <Choice
          label="طريقة الاستلام"
          value={fulfilment}
          pick={setFulfilment}
          options={[
            { value: "pickup", name: "من الفرع" },
            { value: "delivery", name: "توصيل", off: !settings.delivery_enabled },
          ]}
        />
        {delivery && (
          <div className="space-y-2">
            <Label htmlFor="call-address">عنوان التوصيل</Label>
            <Textarea
              id="call-address"
              name="address"
              required
              minLength={5}
              maxLength={300}
              placeholder="الحي والشارع ورقم المبنى"
            />
          </div>
        )}
        <Choice
          label="الدفع"
          value={payment}
          pick={setPay}
          options={[
            { value: "link", name: "رابط دفع", off: !paymentReady },
            { value: "pickup", name: "عند الاستلام", off: delivery },
          ]}
        />
        {delivery && (
          <p className="text-sm text-muted-foreground">طلب التوصيل يُدفع بالرابط فقط.</p>
        )}
        <div className="space-y-2">
          <Label htmlFor="call-note">ملاحظة على الطلب (اختياري)</Label>
          <Input id="call-note" name="note" maxLength={300} autoComplete="off" className="h-11" />
        </div>
        <div className="space-y-4 bg-card lg:sticky lg:-bottom-4 lg:-mb-4 lg:pb-4">
          <dl className="space-y-1 border-t pt-4 tabular-nums">
            {fee > 0 && (
              <div className="flex justify-between">
                <dt>رسوم التوصيل</dt>
                <dd>{formatSar(fee)} ر.س</dd>
              </div>
            )}
            <div className="flex justify-between text-xl font-bold">
              <dt>الإجمالي</dt>
              <dd>{formatSar(total)} ر.س</dd>
            </div>
          </dl>
          {error && (
            <p role="alert" className="font-semibold text-destructive">
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="h-12 w-full text-base"
            disabled={save.isPending || !settings.is_open}
          >
            {save.isPending
              ? "جارٍ الإنشاء"
              : payment === "link"
                ? "إنشاء الطلب ورابط الدفع"
                : "إرسال الطلب للفرع"}
          </Button>
        </div>
      </form>

      {choosing && (
        <Options
          item={choosing}
          close={() => setChoosing(null)}
          add={(choiceIds) => {
            add(choosing, choiceIds);
            setChoosing(null);
          }}
        />
      )}
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  pick,
  options,
}: {
  label: string;
  value: T;
  pick: (value: T) => void;
  options: { value: T; name: string; off?: boolean }[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <RadioGroup
        dir="rtl"
        aria-label={label}
        value={value}
        onValueChange={(next) => pick(next as T)}
        className="grid-cols-2"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-muted-foreground has-[[data-state=checked]]:border-primary"
          >
            <RadioGroupItem value={option.value} disabled={option.off ?? false} />
            <span className="font-semibold">{option.name}</span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

function Options({
  item,
  close,
  add,
}: {
  item: MenuItem;
  close: () => void;
  add: (choiceIds: string[]) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const of = (id: string) => picked[id] ?? [];
  const complete = item.options.every((o) => of(o.id).length >= o.min);
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        dir="rtl"
        className="max-h-dvh overflow-y-auto bg-card [&>button]:left-4 [&>button]:right-auto"
      >
        <DialogHeader className="pe-8 sm:text-start">
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>{item.description ?? "اختر ما يريده العميل."}</DialogDescription>
        </DialogHeader>
        {item.options.map((option) => (
          <fieldset key={option.id}>
            <legend className="mb-2 font-semibold">{option.name}</legend>
            <div className="grid grid-cols-2 gap-2">
              {option.choices.map((choice) => {
                const on = of(option.id).includes(choice.id);
                const full = option.max > 1 && of(option.id).length >= option.max;
                return (
                  <Button
                    key={choice.id}
                    variant={on ? "default" : "outline"}
                    className="h-auto min-h-11 whitespace-normal"
                    aria-pressed={on}
                    disabled={full && !on}
                    onClick={() =>
                      setPicked({
                        ...picked,
                        [option.id]: on
                          ? of(option.id).filter((id) => id !== choice.id)
                          : option.max > 1
                            ? [...of(option.id), choice.id]
                            : [choice.id],
                      })
                    }
                  >
                    {choice.name}
                    {choice.price > 0 && ` (+${formatSar(choice.price)})`}
                  </Button>
                );
              })}
            </div>
          </fieldset>
        ))}
        <DialogFooter className="gap-2">
          <Button variant="ghost" className="h-11" onClick={close}>
            إلغاء
          </Button>
          <Button
            className="h-11"
            disabled={!complete}
            onClick={() => add(item.options.flatMap((o) => of(o.id).map((id) => `${o.id}:${id}`)))}
          >
            إضافة للطلب
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Moyasar closes the link after this long. See createInvoice.
const LINK_LASTS = 20 * 60_000;

function Done({ order, next }: { order: Created; next: () => void }) {
  const [since] = useState(Date.now);
  const url = order.paymentUrl;
  const payment = useQuery({
    // Starts with "orders", so the board's live updates refresh it too.
    queryKey: ["orders", "payment", order.orderNo],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select("payment_status")
        .eq("order_no", order.orderNo)
        .single();
      if (error) throw error;
      return { paid: data.payment_status !== "pending", late: Date.now() - since > LINK_LASTS };
    },
    enabled: url !== null,
    refetchInterval: (query) => (query.state.data?.paid ? false : 5_000),
  });
  const sent = !url || payment.data?.paid;
  const message = `حمرة وجمرة: طلبك رقم ${order.orderNo} بقيمة ${formatSar(order.total)} ر.س. يصل للفرع بعد الدفع من هذا الرابط خلال 20 دقيقة:\n${url}`;
  return (
    <section className="max-w-xl space-y-5 rounded-xl bg-card p-5">
      <div>
        <h2 className="text-2xl font-bold tabular-nums">طلب رقم {order.orderNo}</h2>
        <p role="status" className="mt-2 flex items-center gap-2 text-lg font-semibold">
          {sent ? (
            <CircleCheck aria-hidden className="size-5 shrink-0 text-primary" />
          ) : (
            <Clock aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          )}
          {!url
            ? `وصل للفرع. يدفع العميل ${formatSar(order.total)} ر.س عند الاستلام.`
            : sent
              ? "دفع العميل، ووصل الطلب للفرع."
              : payment.data?.late
                ? "انتهت مهلة الرابط ولم يُدفع. أنشئ الطلب من جديد."
                : `بانتظار دفع ${formatSar(order.total)} ر.س`}
        </p>
      </div>
      {url && !sent && !payment.data?.late && (
        <>
          <p>
            أرسل الرابط للعميل. يعمل 20 دقيقة، ولا يصل الطلب للفرع إلا بعد الدفع، حتى لو بدأت طلبًا
            آخر.
          </p>
          <Input
            readOnly
            dir="ltr"
            aria-label="رابط الدفع"
            value={url}
            onFocus={(event) => event.target.select()}
            className="h-11"
          />
          <div className="flex flex-wrap gap-2">
            <Button asChild className="h-11">
              <a
                href={`https://wa.me/966${order.phone.slice(1)}?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle aria-hidden className="size-5" />
                إرسال عبر واتساب
              </a>
            </Button>
            <Button
              variant="outline"
              className="h-11"
              onClick={() =>
                void navigator.clipboard.writeText(url).then(
                  () => toast.success("نُسخ الرابط."),
                  () => toast.error("لم يُنسخ الرابط. انسخه من الحقل."),
                )
              }
            >
              <Copy aria-hidden className="size-4" />
              نسخ الرابط
            </Button>
          </div>
        </>
      )}
      <Button variant={sent ? "default" : "outline"} className="h-11" onClick={next}>
        <Plus aria-hidden className="size-5" />
        طلب جديد
      </Button>
    </section>
  );
}
