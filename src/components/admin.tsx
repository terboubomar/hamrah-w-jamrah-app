import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Phone } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toHalalas, type Sale } from "@/lib/admin";
import {
  fullMenuFn,
  salesFn,
  setItemAvailableFn,
  updateDeliveryFn,
  updateItemFn,
} from "@/lib/admin.functions";
import { formatSar } from "@/lib/orders";

type Menu = Awaited<ReturnType<typeof fullMenuFn>>;
type Item = Menu["items"][number];

function Status({ error, retry }: { error: unknown; retry: () => void }) {
  return error ? (
    <div role="alert" className="grid justify-items-center gap-3 p-10">
      <p className="font-semibold">تعذّر التحميل. تحقق من الإنترنت.</p>
      <Button className="h-11" onClick={retry}>
        إعادة المحاولة
      </Button>
    </div>
  ) : (
    <p className="p-10 text-center text-muted-foreground">جارٍ التحميل</p>
  );
}

export function MenuTab({ admin }: { admin: boolean }) {
  const load = useServerFn(fullMenuFn);
  const menu = useQuery({ queryKey: ["full-menu"], queryFn: () => load() });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  if (!menu.data) return <Status error={menu.error} retry={() => void menu.refetch()} />;

  const { categories, items } = menu.data;
  const found = items.filter((i) => i.name.includes(search.trim()));
  const out = items.filter((i) => !i.is_active).length;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-2">
        <Input
          type="search"
          aria-label="ابحث عن صنف"
          placeholder="ابحث عن صنف"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-12 bg-card text-base"
        />
        <p className="text-muted-foreground">
          {out ? `نفد الآن: ${out}. ` : ""}الصنف المتوقف يختفي من التطبيق حتى تعيد تشغيله.
        </p>
      </div>
      {categories.map((category) => {
        const list = found.filter((i) => i.category_id === category.id);
        if (!list.length) return null;
        return (
          <section key={category.id} aria-label={category.name}>
            <h2 className="mb-2 text-lg font-bold">{category.name}</h2>
            <ul className="divide-y rounded-xl bg-card">
              {list.map((item) => (
                <MenuRow
                  key={item.id}
                  item={item}
                  menu={menu.data}
                  {...(admin ? { edit: () => setEditing(item) } : {})}
                />
              ))}
            </ul>
          </section>
        );
      })}
      {!found.length && <p className="p-6 text-center">لا يوجد صنف بهذا الاسم.</p>}
      {editing && <EditItem key={editing.id} item={editing} close={() => setEditing(null)} />}
    </div>
  );
}

function MenuRow({ item, menu, edit }: { item: Item; menu: Menu; edit?: () => void }) {
  const client = useQueryClient();
  const save = useServerFn(setItemAvailableFn);
  const change = useMutation({
    mutationFn: (available: boolean) => save({ data: { id: item.id, available } }),
    onSuccess: (_, available) => {
      if (available) return;
      // An offer with this item fixed in it has nothing to pick, so only the branch can stop it.
      const offers = menu.categories.find((c) => c.name === "عروضنا")?.id;
      const inside = menu.items.filter(
        (i) => i.category_id === offers && i.is_active && i.description?.includes(item.name),
      );
      if (inside.length)
        toast.warning(
          `${item.name} ضمن ${inside.map((i) => i.name).join("، ")}. أوقف العرض أيضًا إن لزم.`,
          { duration: 10_000 },
        );
    },
    onError: () => toast.error("لم يُحفظ التغيير. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["full-menu"] }),
  });
  const on = change.isPending ? change.variables : item.is_active;
  return (
    <li className="flex items-center gap-3 p-3">
      {item.image_url && (
        <img
          src={item.image_url}
          alt=""
          loading="lazy"
          className={`size-14 shrink-0 rounded-lg object-cover ${on ? "" : "opacity-50 grayscale"}`}
        />
      )}
      <div className="min-w-0 flex-1">
        <h3 className="font-bold">{item.name}</h3>
        <p className="text-muted-foreground tabular-nums">
          {formatSar(item.price)} ر.س
          {item.stopped && " · متوقف لأن خياراته نفدت"}
        </p>
      </div>
      {edit && (
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          aria-label={`تعديل ${item.name}`}
          onClick={edit}
        >
          <Pencil aria-hidden className="size-5" />
        </Button>
      )}
      <label className="flex min-h-11 items-center sm:w-24 justify-end gap-2 font-semibold">
        <span className={on ? "hidden text-muted-foreground sm:inline" : "text-destructive"}>
          {on ? "متوفر" : "نفد"}
        </span>
        <Switch
          dir="ltr"
          aria-label={`${item.name} متوفر`}
          checked={on}
          disabled={change.isPending}
          onCheckedChange={(next) => change.mutate(next)}
        />
      </label>
    </li>
  );
}

function EditItem({ item, close }: { item: Item; close: () => void }) {
  const client = useQueryClient();
  const update = useServerFn(updateItemFn);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: (data: Parameters<typeof update>[0]["data"]) => update({ data }),
    onSuccess: () => {
      toast.success(`حُفظ ${item.name}.`);
      void client.invalidateQueries({ queryKey: ["full-menu"] });
      close();
    },
    onError: () => setError("لم يُحفظ التغيير. حاول مرة أخرى."),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const price = toHalalas(String(form.get("price")));
    const typed = String(form.get("calories")).trim();
    // Same reading as a price, so Arabic digits work here too.
    const calories = typed ? (toHalalas(typed) ?? 0) / 100 : null;
    if (!price || price < 100) return setError("اكتب سعرًا صحيحًا، من ريال واحد فأكثر.");
    if (calories !== null && (calories < 1 || !Number.isInteger(calories)))
      return setError("اكتب السعرات رقمًا صحيحًا، أو اتركها فارغة.");
    setError("");
    save.mutate({
      id: item.id,
      price,
      description: String(form.get("description")).trim(),
      calories,
    });
  }
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent dir="rtl" className="bg-card [&>button]:left-4 [&>button]:right-auto">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader className="pe-8 sm:text-start">
            <DialogTitle>{item.name}</DialogTitle>
            <DialogDescription>يظهر التعديل للعملاء فور حفظه.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="price">السعر (ر.س)</Label>
              <Input
                id="price"
                name="price"
                inputMode="decimal"
                defaultValue={formatSar(item.price)}
                required
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="calories">السعرات</Label>
              <Input
                id="calories"
                name="calories"
                inputMode="numeric"
                defaultValue={item.calories ?? ""}
                className="h-11"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">الوصف</Label>
            <Textarea
              id="description"
              name="description"
              rows={4}
              maxLength={500}
              defaultValue={item.description ?? ""}
              aria-describedby="description-hint"
            />
            <p id="description-hint" className="text-sm text-muted-foreground">
              اكتب المكونات هنا، فمنها تظهر خيارات «على ذوقك» للعميل.
            </p>
          </div>
          {error && (
            <p role="alert" className="font-semibold text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" className="h-11" onClick={close}>
              إلغاء
            </Button>
            <Button type="submit" className="h-11" disabled={save.isPending}>
              {save.isPending ? "جارٍ الحفظ" : "حفظ"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const periods = [
  { days: 1, name: "اليوم" },
  { days: 7, name: "7 أيام" },
  { days: 30, name: "30 يومًا" },
] as const;

export function SalesTab() {
  const load = useServerFn(salesFn);
  const [days, setDays] = useState<1 | 7 | 30>(1);
  const sales = useQuery({
    queryKey: ["sales", days],
    queryFn: () => load({ data: { days } }),
    refetchInterval: 60_000,
  });
  const data = sales.data;
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          dir="rtl"
          value={String(days)}
          onValueChange={(v) => setDays(Number(v) as 1 | 7 | 30)}
        >
          <TabsList className="h-12" aria-label="الفترة">
            {periods.map((p) => (
              <TabsTrigger key={p.days} value={String(p.days)} className="h-10 px-4 text-base">
                {p.name}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="text-muted-foreground">
          يبدأ اليوم 6:00 صباحًا، فمبيعات ما بعد منتصف الليل تتبع ليلتها.
        </p>
      </div>
      {!data ? (
        <Status error={sales.error} retry={() => void sales.refetch()} />
      ) : (
        <>
          {data.testMode && (
            <p className="rounded-xl bg-muted p-4 font-semibold">
              الدفع في الوضع التجريبي، فهذه الأرقام ليست مبيعات حقيقية.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border lg:grid-cols-4">
            <Figure label="المبيعات" value={`${formatSar(data.revenue)} ر.س`} />
            <Figure
              label="الطلبات"
              value={String(data.count)}
              detail={data.delivery ? `منها ${data.delivery} توصيل` : ""}
            />
            <Figure label="متوسط الطلب" value={`${formatSar(data.average)} ر.س`} />
            <Figure label="مرفوضة" value={String(data.rejected)} detail="غير محسوبة في المبيعات" />
          </dl>
          {data.latest.length === 0 ? (
            <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
              لا توجد طلبات في هذه الفترة
            </p>
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
              <section>
                <h2 className="mb-2 text-lg font-bold">الأكثر طلبًا</h2>
                <ol className="divide-y rounded-xl bg-card">
                  {data.best.map((item) => (
                    <li key={item.name} className="flex items-baseline gap-3 px-4 py-3">
                      <span className="w-10 font-bold tabular-nums text-primary">
                        {item.quantity}×
                      </span>
                      <span className="flex-1 font-semibold">{item.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatSar(item.total)} ر.س
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
              <section>
                <h2 className="mb-2 text-lg font-bold">سجل الطلبات</h2>
                <ul className="divide-y rounded-xl bg-card">
                  {data.latest.map((order) => (
                    <PastOrder key={order.order_no} order={order} />
                  ))}
                </ul>
                {data.count + data.rejected > data.latest.length && (
                  <p className="mt-2 text-muted-foreground">يظهر هنا آخر 200 طلب.</p>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="bg-card p-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
      {detail && <dd className="text-sm text-muted-foreground">{detail}</dd>}
    </div>
  );
}

function state(order: Sale) {
  if (order.status === "rejected")
    return order.payment_status === "refunded" ? "مرفوض، أُعيد المبلغ" : "مرفوض، لم يُعَد المبلغ";
  return { new: "جديد", accepted: "قيد التحضير", ready: "جاهز", collected: "مكتمل" }[order.status];
}

function PastOrder({ order }: { order: Sale }) {
  const time = new Date(order.paid_at).toLocaleString("ar-SA-u-nu-latn-ca-gregory", {
    timeZone: "Asia/Riyadh",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <li>
      <details>
        <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <span className="font-bold tabular-nums">{order.order_no}</span>
          <span className="text-muted-foreground">{time}</span>
          <span className={order.status === "rejected" ? "font-semibold text-destructive" : ""}>
            {state(order)}
          </span>
          <span className="ms-auto font-bold tabular-nums">{formatSar(order.total)} ر.س</span>
        </summary>
        <div className="space-y-2 px-4 pb-4">
          <ul>
            {order.items.map((line, i) => (
              <li key={i}>
                {line.quantity}× {[line.name, ...line.choices].join("، ")}
                {line.note && <span className="text-muted-foreground"> ({line.note})</span>}
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap items-center gap-x-4">
            {order.customer_name}
            <a
              href={`tel:${order.customer_phone}`}
              className="inline-flex min-h-11 items-center gap-1.5 underline"
            >
              <Phone aria-hidden className="size-4" />
              <span dir="ltr">{order.customer_phone}</span>
            </a>
            {order.fulfilment === "delivery" ? "توصيل" : "استلام"}
          </p>
        </div>
      </details>
    </li>
  );
}

export type StoreSettings = { is_open: boolean; delivery_enabled: boolean; delivery_fee: number };

export function SettingsTab({ settings }: { settings: StoreSettings }) {
  const client = useQueryClient();
  const update = useServerFn(updateDeliveryFn);
  const [enabled, setEnabled] = useState(settings.delivery_enabled);
  const [fee, setFee] = useState(formatSar(settings.delivery_fee));
  const halalas = toHalalas(fee);
  const valid = halalas !== null && halalas <= 20_000;
  const save = useMutation({
    mutationFn: () => update({ data: { enabled, fee: halalas ?? settings.delivery_fee } }),
    onSuccess: () => toast.success("حُفظت الإعدادات."),
    onError: () => toast.error("لم يُحفظ التغيير. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) save.mutate();
      }}
      className="mx-auto max-w-md space-y-5 rounded-xl bg-card p-5"
    >
      <h2 className="text-lg font-bold">التوصيل</h2>
      <label className="flex min-h-11 items-center justify-between gap-3 font-semibold">
        استقبال طلبات التوصيل
        <Switch dir="ltr" checked={enabled} onCheckedChange={setEnabled} />
      </label>
      <div className="space-y-2">
        <Label htmlFor="fee">رسوم التوصيل (ر.س)</Label>
        <Input
          id="fee"
          inputMode="decimal"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          disabled={!enabled}
          aria-invalid={!valid}
          aria-describedby="fee-error"
          className="h-11"
        />
        <p id="fee-error" role="alert" className="text-sm font-semibold text-destructive">
          {valid ? "" : "اكتب مبلغًا من 0 إلى 200 ريال."}
        </p>
      </div>
      <Button type="submit" className="h-12 w-full text-base" disabled={!valid || save.isPending}>
        {save.isPending ? "جارٍ الحفظ" : "حفظ"}
      </Button>
    </form>
  );
}
