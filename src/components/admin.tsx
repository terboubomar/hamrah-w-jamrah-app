import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  Car,
  CircleCheck,
  CircleX,
  Download,
  Pencil,
  Phone,
  Receipt,
  Search,
  ShoppingBag,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { isToCar, riyadh, toCsv, toHalalas, type Role, type Sale } from "@/lib/admin";
import {
  customersFn,
  dashboardFn,
  exportOrdersFn,
  fullMenuFn,
  ordersFn,
  setCategoryActiveFn,
  setItemAvailableFn,
  updateDeliveryFn,
  updateItemFn,
} from "@/lib/admin.functions";
import { AT_PICKUP, formatSar } from "@/lib/orders";

type Menu = Awaited<ReturnType<typeof fullMenuFn>>;
type Item = Menu["items"][number];

export function Status({ error, retry }: { error: unknown; retry: () => void }) {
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

export function MenuTab({ role }: { role: Role }) {
  const admin = role === "admin";
  const load = useServerFn(fullMenuFn);
  const menu = useQuery({ queryKey: ["full-menu"], queryFn: () => load() });
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  if (!menu.data) return <Status error={menu.error} retry={() => void menu.refetch()} />;

  const { categories, items } = menu.data;
  const found = items.filter((i) => i.name.includes(search.trim()));
  const out = items.filter((i) => !i.is_active).length;
  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-2">
        <Input
          type="search"
          aria-label="ابحث عن صنف"
          placeholder="ابحث عن صنف"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-12 bg-card text-base"
        />
        <p className="text-muted-foreground">
          {out ? `نفد الآن: ${out}. ` : ""}الصنف المتوقف يختفي من التطبيق
          {role === "agent" ? "" : " حتى تعيد تشغيله"}.
        </p>
      </div>
      {categories.map((category) => {
        const list = found.filter((i) => i.category_id === category.id);
        if (!list.length) return null;
        return (
          <section key={category.id} aria-label={category.name}>
            <CategoryHeader category={category} count={list.length} admin={admin} />
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {list.map((item) => (
                <ProductCard
                  key={item.id}
                  item={item}
                  menu={menu.data}
                  viewOnly={role === "agent"}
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

function CategoryHeader({
  category,
  count,
  admin,
}: {
  category: Menu["categories"][number];
  count: number;
  admin: boolean;
}) {
  const client = useQueryClient();
  const save = useServerFn(setCategoryActiveFn);
  const change = useMutation({
    mutationFn: (active: boolean) => save({ data: { id: category.id, active } }),
    onError: () => toast.error("لم يُحفظ التغيير. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["full-menu"] }),
  });
  const on = change.isPending ? change.variables : category.is_active;
  return (
    <div className="mb-2 flex min-h-11 items-center gap-2">
      <h2 className="text-lg font-bold">{category.name}</h2>
      <span className="tabular-nums text-muted-foreground">{count}</span>
      {!on && <span className="font-semibold text-destructive">مخفية من التطبيق</span>}
      {admin && (
        <label className="ms-auto flex min-h-11 items-center gap-2 text-muted-foreground">
          إظهار الفئة
          <Switch
            dir="ltr"
            aria-label={`إظهار فئة ${category.name}`}
            checked={on}
            disabled={change.isPending}
            onCheckedChange={(next) => change.mutate(next)}
          />
        </label>
      )}
    </div>
  );
}

function ProductCard({
  item,
  menu,
  viewOnly,
  edit,
}: {
  item: Item;
  menu: Menu;
  viewOnly: boolean;
  edit?: () => void;
}) {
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
    <li className="flex flex-col overflow-hidden rounded-xl bg-card">
      <div className="aspect-[4/3] bg-muted">
        {item.image_url && (
          <img
            src={item.image_url}
            alt=""
            loading="lazy"
            className={`size-full object-cover ${on ? "" : "opacity-50 grayscale"}`}
          />
        )}
      </div>
      <div className="flex-1 px-3 pt-3">
        <h3 className="font-bold leading-snug">{item.name}</h3>
        <p className="tabular-nums text-muted-foreground">{formatSar(item.price)} ر.س</p>
        {item.stopped && <p className="text-sm text-destructive">متوقف لأن خياراته نفدت</p>}
      </div>
      <div className="flex min-h-14 items-center px-3">
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <Switch
            dir="ltr"
            className={viewOnly ? "hidden" : ""}
            aria-label={`${item.name} متوفر`}
            checked={on}
            disabled={change.isPending}
            onCheckedChange={(next) => change.mutate(next)}
          />
          <span className={on ? "text-muted-foreground" : "text-destructive"}>
            {on ? "متوفر" : "نفد"}
          </span>
        </label>
        {edit && (
          <Button
            variant="ghost"
            size="icon"
            className="-me-2 ms-auto size-11"
            aria-label={`تعديل ${item.name}`}
            onClick={edit}
          >
            <Pencil aria-hidden className="size-5" />
          </Button>
        )}
      </div>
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

type Days = (typeof periods)[number]["days"];

function PeriodPicker({ days, pick }: { days: Days; pick: (days: Days) => void }) {
  return (
    <Tabs dir="rtl" value={String(days)} onValueChange={(v) => pick(Number(v) as Days)}>
      <TabsList className="h-12 bg-card" aria-label="الفترة">
        {periods.map((p) => (
          <TabsTrigger
            key={p.days}
            value={String(p.days)}
            className="h-10 px-4 text-base data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
          >
            {p.name}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export function DashboardTab() {
  const load = useServerFn(dashboardFn);
  const [days, setDays] = useState<Days>(7);
  const sales = useQuery({
    queryKey: ["dashboard", days],
    queryFn: () => load({ data: { days } }),
    refetchInterval: 60_000,
  });
  const data = sales.data;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <PeriodPicker days={days} pick={setDays} />
        <p className="text-muted-foreground">يبدأ اليوم 6:00 صباحًا.</p>
      </div>
      {!data ? (
        <Status error={sales.error} retry={() => void sales.refetch()} />
      ) : (
        <>
          {data.testMode && (
            <p className="rounded-xl bg-card p-4 font-semibold">
              الدفع في الوضع التجريبي، فهذه الأرقام ليست مبيعات حقيقية.
            </p>
          )}
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure icon={Banknote} label="المبيعات" value={`${formatSar(data.revenue)} ر.س`} />
            <Figure icon={ShoppingBag} label="عدد الطلبات" value={data.count} />
            <Figure icon={CircleCheck} label="الطلبات المكتملة" value={data.completed} />
            <Figure icon={Receipt} label="متوسط الطلب" value={`${formatSar(data.average)} ر.س`} />
            <Figure icon={Store} label="استلام من الفرع" value={data.pickup} />
            <Figure icon={Car} label="استلام من السيارة" value={data.car} />
            <Figure icon={Truck} label="طلبات التوصيل" value={data.delivery} />
            <Figure icon={CircleX} label="طلبات مرفوضة" value={data.rejected} />
          </dl>
          {data.count === 0 ? (
            <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
              لا توجد مبيعات في هذه الفترة
            </p>
          ) : (
            <div className={days === 1 ? "" : "grid items-start gap-5 xl:grid-cols-[3fr_2fr]"}>
              {days !== 1 && <DailyChart key={days} daily={data.daily} />}
              <section className="rounded-xl bg-card p-5">
                <h2 className="mb-2 text-lg font-bold">الأكثر طلبًا</h2>
                <ol className="divide-y">
                  {data.best.map((item) => (
                    <li key={item.name} className="flex items-baseline gap-3 py-2.5">
                      <span className="w-10 font-bold tabular-nums">{item.quantity}×</span>
                      <span className="flex-1 font-semibold">{item.name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatSar(item.total)} ر.س
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Figure({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-card p-4">
      <div className="min-w-0 flex-1">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="text-lg font-bold tabular-nums sm:text-xl">{value}</dd>
      </div>
      <Icon
        aria-hidden
        className="hidden size-10 shrink-0 rounded-lg bg-muted p-2.5 min-[420px]:block"
      />
    </div>
  );
}

type Daily = Awaited<ReturnType<typeof dashboardFn>>["daily"];

function DailyChart({ daily }: { daily: Daily }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = Math.max(...daily.map((d) => d.total), 1);
  const shown = picked === null ? null : daily[picked];
  const name = (iso: string, more: Intl.DateTimeFormatOptions = {}) =>
    riyadh(iso, { day: "numeric", month: "long", ...more });
  const every = daily.length > 7 ? 5 : 1;
  return (
    <section className="rounded-xl bg-card p-5">
      <h2 className="text-lg font-bold">المبيعات اليومية</h2>
      <p className="min-h-7 tabular-nums text-muted-foreground">
        {shown
          ? `${name(shown.day, { weekday: "long" })}: ${formatSar(shown.total)} ر.س، ${shown.count} طلب`
          : "مرّر على أي يوم أو المسه لترى مبيعاته."}
      </p>
      <p className="mt-3 text-sm tabular-nums text-muted-foreground">{formatSar(top)} ر.س</p>
      <div
        aria-hidden
        dir="ltr"
        className="flex h-48 border-y"
        onPointerLeave={() => setPicked(null)}
      >
        {daily.map((d, i) => (
          <div
            key={d.day}
            data-day={i}
            className="flex flex-1 items-end justify-center px-px"
            onPointerEnter={() => setPicked(i)}
            onClick={() => setPicked(i)}
          >
            <div
              className={`w-full max-w-8 rounded-t-sm bg-primary transition-opacity ${
                picked === null || picked === i ? "" : "opacity-40"
              }`}
              style={{ height: `${(d.total / top) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden dir="ltr" className="mt-1 flex text-sm text-muted-foreground">
        {daily.map((d, i) => (
          <span key={d.day} className="flex w-0 flex-1 justify-center whitespace-nowrap">
            {(daily.length - 1 - i) % every === 0 &&
              // The hidden direction marks would scramble the date here.
              riyadh(d.day, { day: "numeric", month: "numeric" }).replace(/[^\d/]/g, "")}
          </span>
        ))}
      </div>
      <details className="mt-4">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
          عرض الأرقام في جدول
        </summary>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-start">اليوم</TableHead>
              <TableHead className="text-start">الطلبات</TableHead>
              <TableHead className="text-start">المبيعات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {[...daily].reverse().map((d) => (
              <TableRow key={d.day}>
                <TableCell>{name(d.day)}</TableCell>
                <TableCell>{d.count}</TableCell>
                <TableCell>{formatSar(d.total)} ر.س</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </details>
    </section>
  );
}

const states = { all: "كل الحالات", open: "نشط", collected: "مكتمل", rejected: "مرفوض" };
const types = {
  all: "كل أنواع الطلبات",
  pickup: "استلام من الفرع",
  car: "استلام من السيارة",
  delivery: "توصيل",
};

function Filter<T extends string>({
  label,
  options,
  value,
  pick,
}: {
  label: string;
  options: Record<T, string>;
  value: T;
  pick: (value: T) => void;
}) {
  return (
    <Select dir="rtl" value={value} onValueChange={(v) => pick(v as T)}>
      <SelectTrigger
        aria-label={label}
        className="h-12 w-auto min-w-40 flex-1 text-base sm:flex-none"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.entries(options) as [T, string][]).map(([key, name]) => (
          <SelectItem key={key} value={key} className="min-h-11 text-base">
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

// Spaces keep the first zero when Excel opens the file.
const spaced = (phone: string) => phone.replace(/^(\d{3})(\d{3})(\d+)$/, "$1 $2 $3");

export function OrderLogTab({ role }: { role: Role }) {
  const load = useServerFn(ordersFn);
  const loadAll = useServerFn(exportOrdersFn);
  const [filter, setFilter] = useState({
    days: 7 as Days,
    search: "",
    state: "all" as keyof typeof states,
    type: "all" as keyof typeof types,
  });
  const [page, setPage] = useState(0);
  const change = (next: Partial<typeof filter>) => {
    setFilter({ ...filter, ...next });
    setPage(0);
  };
  const log = useQuery({
    queryKey: ["order-log", filter, page],
    queryFn: () => load({ data: { ...filter, page } }),
  });
  const download = useMutation({
    mutationFn: () => loadAll({ data: filter }),
    onSuccess: (orders) =>
      save(
        "orders.csv",
        toCsv([
          ["رقم الطلب", "الوقت", "الحالة", "النوع", "العميل", "الجوال", "الأصناف", "المبلغ (ر.س)"],
          ...orders.map((o) => [
            o.order_no,
            riyadh(o.paid_at, { dateStyle: "short", timeStyle: "short" }),
            state(o),
            type(o),
            o.customer_name,
            spaced(o.customer_phone),
            o.items.map((l) => `${l.quantity}× ${[l.name, ...l.choices].join("، ")}`).join(" | "),
            o.total / 100,
          ]),
        ]),
      ),
    onError: () => toast.error("لم يكتمل التنزيل. حاول مرة أخرى."),
  });
  const data = log.data;
  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-xl bg-card p-4">
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            change({ search: String(new FormData(event.currentTarget).get("search")).trim() });
          }}
        >
          <Input
            type="search"
            name="search"
            inputMode="numeric"
            maxLength={30}
            aria-label="رقم الطلب أو الجوال"
            placeholder="رقم الطلب أو الجوال"
            className="h-12 text-base"
            // Clearing the box brings the full list back.
            onChange={(event) => event.target.value || change({ search: "" })}
          />
          <Button type="submit" size="icon" className="size-12 shrink-0" aria-label="بحث">
            <Search aria-hidden className="size-5" />
          </Button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          {filter.search ? (
            <p className="py-3 text-muted-foreground">يشمل البحث كل الفترات.</p>
          ) : (
            <PeriodPicker days={filter.days} pick={(days) => change({ days })} />
          )}
          <Filter
            label="حالة الطلب"
            options={states}
            value={filter.state}
            pick={(state) => change({ state })}
          />
          <Filter
            label="نوع الطلب"
            options={types}
            value={filter.type}
            pick={(type) => change({ type })}
          />
        </div>
      </div>
      {!data ? (
        <Status error={log.error} retry={() => void log.refetch()} />
      ) : data.total === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          لا توجد طلبات مطابقة
        </p>
      ) : (
        <section aria-label="نتائج السجل">
          <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
            <p className="tabular-nums text-muted-foreground">عدد الطلبات: {data.total}</p>
            {role === "admin" && (
              <Button
                variant="outline"
                className="h-11"
                disabled={download.isPending}
                onClick={() => download.mutate()}
              >
                <Download aria-hidden className="size-4" />
                {download.isPending ? "جارٍ التجهيز" : "تحميل Excel"}
              </Button>
            )}
          </div>
          <ul className="divide-y rounded-xl bg-card">
            {data.orders.map((order) => (
              <PastOrder key={order.order_no} order={order} />
            ))}
          </ul>
          {data.pages > 1 && (
            <nav aria-label="الصفحات" className="mt-3 flex items-center justify-center gap-4">
              <Button
                variant="outline"
                className="h-11"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                السابق
              </Button>
              <span className="tabular-nums">
                {page + 1} من {data.pages}
              </span>
              <Button
                variant="outline"
                className="h-11"
                disabled={page + 1 >= data.pages}
                onClick={() => setPage(page + 1)}
              >
                التالي
              </Button>
            </nav>
          )}
        </section>
      )}
    </div>
  );
}

function state(order: Sale) {
  const atPickup = order.payment_id === AT_PICKUP;
  if (order.status === "rejected" && atPickup) return "ملغي، لم يُدفع";
  if (order.status === "rejected")
    return order.payment_status === "refunded" ? "مرفوض، أُعيد المبلغ" : "مرفوض، لم يُعَد المبلغ";
  const now = { new: "جديد", accepted: "قيد التحضير", ready: "جاهز", collected: "مكتمل" }[
    order.status
  ];
  if (!atPickup) return now;
  return `${now}، ${order.status === "collected" ? "دُفع في الفرع" : "الدفع عند الاستلام"}`;
}

const type = (order: Sale) =>
  types[order.fulfilment === "delivery" ? "delivery" : isToCar(order) ? "car" : "pickup"];

function PastOrder({ order }: { order: Sale }) {
  return (
    <li>
      <details>
        <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
          <span className="font-bold tabular-nums">{order.order_no}</span>
          <span
            className={`rounded-md bg-muted px-2 py-0.5 text-sm font-semibold ${
              order.status === "rejected" ? "text-destructive" : ""
            }`}
          >
            {state(order)}
          </span>
          <span className="ms-auto font-bold tabular-nums sm:order-last sm:ms-0 sm:w-28 sm:text-end">
            {formatSar(order.total)} ر.س
          </span>
          <span className="w-full text-muted-foreground sm:ms-auto sm:w-auto">
            {type(order)}،{" "}
            {riyadh(order.paid_at, {
              day: "numeric",
              month: "long",
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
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
          {order.note && <p className="whitespace-pre-line">ملاحظة: {order.note}</p>}
          <p className="flex flex-wrap items-center gap-x-4">
            {order.customer_name}
            <PhoneLink phone={order.customer_phone} />
          </p>
        </div>
      </details>
    </li>
  );
}

const PhoneLink = ({ phone }: { phone: string }) => (
  <a href={`tel:${phone}`} className="inline-flex min-h-11 items-center gap-1.5 underline">
    <Phone aria-hidden className="size-4" />
    <span dir="ltr">{phone}</span>
  </a>
);

export function CustomersTab() {
  const load = useServerFn(customersFn);
  const list = useQuery({ queryKey: ["customers"], queryFn: () => load() });
  const [search, setSearch] = useState("");
  if (!list.data) return <Status error={list.error} retry={() => void list.refetch()} />;
  const { customers, total } = list.data;
  const found = customers.filter((c) => `${c.name} ${c.phone}`.includes(search.trim()));
  return (
    <div className="space-y-4">
      <div className="max-w-xl space-y-2">
        <Input
          type="search"
          aria-label="ابحث بالاسم أو الجوال"
          placeholder="ابحث بالاسم أو الجوال"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-12 bg-card text-base"
        />
        <p className="text-muted-foreground">
          من طلبوا خلال آخر 12 شهرًا: {total}.
          {total > customers.length && ` يظهر هنا آخر ${customers.length}.`}
        </p>
      </div>
      {found.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          {total ? "لا يوجد عميل مطابق" : "لا يوجد عملاء بعد"}
        </p>
      ) : (
        <ul className="divide-y rounded-xl bg-card">
          {found.map((c) => (
            <li key={c.phone} className="flex flex-wrap items-center gap-x-5 px-4 py-2">
              <div className="min-w-40 flex-1">
                <h3 className="font-bold">{c.name}</h3>
                <PhoneLink phone={c.phone} />
              </div>
              <p className="w-24 tabular-nums">الطلبات: {c.count}</p>
              <p className="w-32 font-bold tabular-nums sm:text-end">{formatSar(c.total)} ر.س</p>
              <p className="text-muted-foreground max-sm:w-full sm:w-44 sm:text-end">
                آخر طلب {riyadh(c.last, { day: "numeric", month: "long" })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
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
      className="max-w-md space-y-5 rounded-xl bg-card p-5"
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
