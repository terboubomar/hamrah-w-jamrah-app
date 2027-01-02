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
  SearchX,
  ShoppingBag,
  Store,
  Truck,
  Users,
  Utensils,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  DataTable,
  DetailPanel,
  EmptyState,
  FilterBar,
  MetricCard,
  SearchInput,
  SectionHeader,
  Segments,
  SettingsRow,
  Status,
  StatusBadge,
  SURFACE,
} from "@/components/panel";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { saveFailed, useUnsavedWarning } from "@/hooks/use-panel";
import {
  orderTypes,
  payName,
  riyadh,
  stateName,
  toHalalas,
  typeName,
  type Role,
  type Sale,
} from "@/lib/admin";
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
import type { BranchRow } from "@/lib/operations";
import { AT_PICKUP, formatSar } from "@/lib/orders";
import { saveFile, toXlsx } from "@/lib/workbook";

type Menu = Awaited<ReturnType<typeof fullMenuFn>>;
type Item = Menu["items"][number];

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
        <SearchInput
          label="ابحث عن صنف"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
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
            <ul className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @4xl:grid-cols-4 @6xl:grid-cols-5">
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
      {!found.length && <EmptyState icon={Utensils} title="لا يوجد صنف بهذا الاسم" />}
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
    onError: () => saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["full-menu"] }),
  });
  const on = change.isPending ? change.variables : category.is_active;
  return (
    <SectionHeader title={category.name} detail={count}>
      {!on && <span className="font-semibold text-destructive">مخفية من التطبيق</span>}
      {admin && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-muted-foreground">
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
    </SectionHeader>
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
    onError: () => saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["full-menu"] }),
  });
  const on = change.isPending ? change.variables : item.is_active;
  return (
    <li className={`flex flex-col overflow-hidden ${SURFACE}`}>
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
        <h3 className="text-lg font-bold">{item.name}</h3>
        <p className="tabular-nums text-muted-foreground">{formatSar(item.price)} ر.س</p>
        {item.stopped && <p className="text-sm text-destructive">متوقف لأن خياراته نفدت</p>}
      </div>
      <div className="flex min-h-14 items-center px-3">
        <label
          className={`flex min-h-11 items-center gap-2 font-semibold ${viewOnly ? "" : "cursor-pointer"}`}
        >
          <Switch
            dir="ltr"
            className={viewOnly ? "hidden" : ""}
            aria-label={`${item.name} متوفر`}
            checked={on}
            disabled={change.isPending}
            onCheckedChange={(next) => change.mutate(next)}
          />
          <span className={on ? "text-success" : "text-destructive"}>{on ? "متوفر" : "نفد"}</span>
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
    <DetailPanel
      title={item.name}
      description="يظهر التعديل للعملاء فور حفظه."
      close={close}
      onSubmit={submit}
      footer={(leave) => (
        <>
          <Button type="submit" loading={save.isPending} className="flex-1">
            حفظ
          </Button>
          <Button type="button" variant="ghost" onClick={leave}>
            إلغاء
          </Button>
        </>
      )}
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="price">السعر (ر.س)</Label>
          <Input
            id="price"
            name="price"
            inputMode="decimal"
            defaultValue={formatSar(item.price)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="calories">السعرات</Label>
          <Input
            id="calories"
            name="calories"
            inputMode="numeric"
            defaultValue={item.calories ?? ""}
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
    </DetailPanel>
  );
}

const periods = [
  { days: 1, name: "اليوم" },
  { days: 7, name: "7 أيام" },
  { days: 30, name: "30 يومًا" },
] as const;

type Days = (typeof periods)[number]["days"];

// shortcut: three ready periods; free dates need the server to accept two dates.
const DateRangePicker = ({ days, pick }: { days: Days; pick: (days: Days) => void }) => (
  <Segments
    label="الفترة"
    value={String(days)}
    pick={(value) => pick(Number(value) as Days)}
    options={periods.map((p) => ({ value: String(p.days), name: p.name }))}
  />
);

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
        <DateRangePicker days={days} pick={setDays} />
        <p className="text-muted-foreground">
          يبدأ اليوم 6:00 صباحًا. المقارنة مع الفترة السابقة حتى هذه الساعة.
        </p>
      </div>
      {!data ? (
        <Status error={sales.error} retry={() => void sales.refetch()} />
      ) : (
        <>
          {data.testMode && (
            <p className="rounded-xl bg-info-subtle p-4 font-semibold text-info">
              الدفع في الوضع التجريبي، فهذه الأرقام ليست مبيعات حقيقية.
            </p>
          )}
          <dl className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
            {(
              [
                [Banknote, "المبيعات", "revenue", true],
                [ShoppingBag, "عدد الطلبات", "count", false],
                [Receipt, "متوسط الطلب", "average", true],
                [CircleCheck, "الطلبات المكتملة", "completed", false],
              ] as const
            ).map(([icon, label, key, money]) => (
              <MetricCard
                key={key}
                icon={icon}
                label={label}
                value={money ? formatSar(data[key]) : data[key]}
                {...(money ? { unit: "ر.س" } : {})}
                now={data[key]}
                before={data.before[key]}
              />
            ))}
          </dl>
          {data.count === 0 ? (
            <EmptyState icon={Receipt} title="لا توجد مبيعات في هذه الفترة" />
          ) : (
            <div className={days === 1 ? "" : "grid items-start gap-5 @5xl:grid-cols-[3fr_2fr]"}>
              {days !== 1 && <DailyChart key={days} daily={data.daily} />}
              <div className={`grid items-start gap-5 ${days === 1 ? "@3xl:grid-cols-2" : ""}`}>
                <OrderTypes data={data} />
                <section className={`p-5 ${SURFACE}`}>
                  <h2 className="mb-2 text-xl font-bold">الأكثر طلبًا</h2>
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
            </div>
          )}
        </>
      )}
    </div>
  );
}

type Totals = Awaited<ReturnType<typeof dashboardFn>>;
type Daily = Totals["daily"];

function OrderTypes({ data }: { data: Totals }) {
  const rows = [
    { name: orderTypes.pickup, icon: Store, count: data.pickup },
    { name: orderTypes.car, icon: Car, count: data.car },
    { name: orderTypes.delivery, icon: Truck, count: data.delivery },
  ];
  return (
    <section className={`p-5 ${SURFACE}`}>
      <h2 className="mb-3 text-xl font-bold">أنواع الطلبات</h2>
      <ul className="space-y-3">
        {rows.map(({ name, icon: Icon, count }) => (
          <li key={name}>
            <p className="flex items-center gap-2">
              <Icon aria-hidden className="size-4 text-muted-foreground" />
              <span className="flex-1 font-semibold">{name}</span>
              <span className="font-bold tabular-nums">{count}</span>
            </p>
            <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground"
                style={{ width: `${(count / data.count) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex items-center gap-2 border-t pt-3">
        <CircleX aria-hidden className="size-4 text-muted-foreground" />
        <span className="flex-1">مرفوضة، غير محسوبة</span>
        <span className="font-bold tabular-nums">{data.rejected}</span>
      </p>
    </section>
  );
}

function DailyChart({ daily }: { daily: Daily }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = Math.max(...daily.map((d) => d.total), 1);
  const shown = picked === null ? null : daily[picked];
  const name = (iso: string, more: Intl.DateTimeFormatOptions = {}) =>
    riyadh(iso, { day: "numeric", month: "long", ...more });
  const every = daily.length > 7 ? 5 : 1;
  return (
    <section className={`p-5 ${SURFACE}`}>
      <h2 className="text-xl font-bold">المبيعات اليومية</h2>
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
        <table className="w-full tabular-nums">
          <thead>
            <tr className="border-b text-start text-sm text-muted-foreground">
              {["اليوم", "الطلبات", "المبيعات"].map((head) => (
                <th key={head} scope="col" className="py-2 text-start font-semibold">
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {[...daily].reverse().map((d) => (
              <tr key={d.day}>
                <td className="py-2">{name(d.day)}</td>
                <td>{d.count}</td>
                <td>{formatSar(d.total)} ر.س</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

const states = { all: "كل الحالات", open: "نشط", collected: "مكتمل", rejected: "مرفوض" };
const types = { all: "كل أنواع الطلبات", ...orderTypes };

export function Filter<T extends string>({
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
    // Radix sends an empty value when a hidden page comes back with another one. Nobody picked that.
    <Select dir="rtl" value={value} onValueChange={(v) => v in options && pick(v as T)}>
      <SelectTrigger
        aria-label={label}
        className="h-13 w-auto min-w-40 flex-1 cursor-pointer @3xl:flex-none"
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

export function OrderLogTab({ role, search = "" }: { role: Role; search?: string }) {
  const load = useServerFn(ordersFn);
  const loadAll = useServerFn(exportOrdersFn);
  const [filter, setFilter] = useState({
    days: 7 as Days,
    search,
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
    mutationFn: async () => {
      const orders = await loadAll({ data: filter });
      saveFile(
        "orders.xlsx",
        await toXlsx({
          title: "سجل الطلبات",
          file: "orders",
          facts: [],
          sheets: [
            {
              name: "سجل الطلبات",
              columns: [
                { name: "رقم الطلب", width: 12 },
                { name: "الوقت", type: "time" },
                { name: "الحالة" },
                { name: "الدفع" },
                { name: "النوع" },
                { name: "العميل" },
                { name: "الجوال" },
                { name: "الأصناف", width: 60 },
                { name: "المبلغ", type: "money" },
              ],
              rows: orders.map((o) => [
                String(o.order_no),
                o.paid_at,
                stateName(o),
                payName(o),
                typeName(o),
                o.customer_name,
                o.customer_phone,
                o.items
                  .map((l) => `${l.quantity}× ${[l.name, ...l.choices].join("، ")}`)
                  .join(" | "),
                o.total,
              ]),
            },
          ],
        }),
      );
    },
    onError: () => saveFailed("لم يكتمل التنزيل. حاول مرة أخرى."),
  });
  const data = log.data;
  return (
    <div className="space-y-5">
      <FilterBar>
        <form
          role="search"
          className="flex w-full gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            change({ search: String(new FormData(event.currentTarget).get("search")).trim() });
          }}
        >
          <SearchInput
            name="search"
            inputMode="numeric"
            maxLength={30}
            label="رقم الطلب أو الجوال"
            defaultValue={search}
            className="flex-1"
            // Clearing the box brings the full list back.
            onChange={(event) => event.target.value || change({ search: "" })}
          />
          <Button type="submit" variant="secondary">
            بحث
          </Button>
        </form>
        {filter.search ? (
          <p className="py-3 text-muted-foreground">يشمل البحث كل الفترات.</p>
        ) : (
          <DateRangePicker days={filter.days} pick={(days) => change({ days })} />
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
      </FilterBar>
      {!data ? (
        <Status error={log.error} retry={() => void log.refetch()} />
      ) : data.total === 0 ? (
        <EmptyState icon={SearchX} title="لا توجد طلبات مطابقة">
          جرّب فترة أطول أو رقمًا آخر.
        </EmptyState>
      ) : (
        <section aria-label="نتائج السجل">
          <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
            <p className="tabular-nums text-muted-foreground">عدد الطلبات: {data.total}</p>
            {role === "admin" && (
              <Button
                variant="outline"
                loading={download.isPending}
                onClick={() => download.mutate()}
              >
                <Download aria-hidden />
                تحميل Excel
              </Button>
            )}
          </div>
          <DataTable
            label="سجل الطلبات"
            rows={data.orders}
            rowKey={(o) => o.order_no}
            columns={[
              {
                name: "الطلب",
                cell: (o) => (
                  // The link covers the whole row.
                  <a
                    href={`#order=${o.id}`}
                    className="font-bold tabular-nums after:absolute after:inset-0"
                  >
                    {o.order_no}
                  </a>
                ),
              },
              {
                name: "الحالة",
                cell: (o) => <StatusBadge status={o.status}>{stateName(o)}</StatusBadge>,
              },
              { name: "العميل", cell: (o) => o.customer_name, className: "@max-3xl:order-2" },
              {
                name: "النوع",
                cell: (o) => typeName(o),
                className: "text-muted-foreground @max-3xl:order-3",
              },
              {
                name: "الوقت",
                cell: (o) =>
                  riyadh(o.paid_at, {
                    day: "numeric",
                    month: "long",
                    hour: "numeric",
                    minute: "2-digit",
                  }),
                className: "text-muted-foreground tabular-nums @max-3xl:order-4",
              },
              {
                name: "المبلغ",
                cell: (o) => `${formatSar(o.total)} ر.س`,
                className:
                  "whitespace-nowrap font-bold tabular-nums @max-3xl:order-1 @max-3xl:ms-auto",
              },
            ]}
          />
          {data.pages > 1 && (
            <nav aria-label="الصفحات" className="mt-3 flex items-center justify-center gap-4">
              <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
                السابق
              </Button>
              <span className="tabular-nums">
                {page + 1} من {data.pages}
              </span>
              <Button
                variant="outline"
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

const PhoneLink = ({ phone }: { phone: string }) => (
  <a
    href={`tel:${phone}`}
    className="inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4"
  >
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
        <SearchInput
          label="ابحث بالاسم أو الجوال"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-muted-foreground">
          من طلبوا خلال آخر 12 شهرًا: {total}.
          {total > customers.length && ` يظهر هنا آخر ${customers.length}.`}
        </p>
      </div>
      {found.length === 0 ? (
        <EmptyState icon={Users} title={total ? "لا يوجد عميل مطابق" : "لا يوجد عملاء بعد"} />
      ) : (
        <DataTable
          label="العملاء"
          rows={found}
          rowKey={(c) => c.phone}
          columns={[
            {
              name: "العميل",
              cell: (c) => <h2 className="text-lg font-bold">{c.name}</h2>,
              className: "@max-3xl:flex-1",
            },
            {
              name: "الجوال",
              cell: (c) => <PhoneLink phone={c.phone} />,
              className: "@max-3xl:order-2 @max-3xl:w-full",
            },
            {
              name: "الطلبات",
              cell: (c) => c.count,
              labelled: true,
              className: "tabular-nums @max-3xl:order-3",
            },
            {
              name: "آخر طلب",
              cell: (c) => riyadh(c.last, { day: "numeric", month: "long" }),
              labelled: true,
              className: "text-muted-foreground @max-3xl:order-3",
            },
            {
              name: "إجمالي المشتريات",
              cell: (c) => `${formatSar(c.total)} ر.س`,
              className: "whitespace-nowrap font-bold tabular-nums",
            },
          ]}
        />
      )}
    </div>
  );
}

export type StoreSettings = BranchRow & { delivery_enabled: boolean; delivery_fee: number };

export function SettingsTab({ settings }: { settings: StoreSettings }) {
  const client = useQueryClient();
  const update = useServerFn(updateDeliveryFn);
  const [enabled, setEnabled] = useState(settings.delivery_enabled);
  const [fee, setFee] = useState(formatSar(settings.delivery_fee));
  const halalas = toHalalas(fee);
  const valid = halalas !== null && halalas <= 20_000;
  const changed = enabled !== settings.delivery_enabled || halalas !== settings.delivery_fee;
  useUnsavedWarning(changed, "إعدادات التوصيل");
  const save = useMutation({
    mutationFn: () => update({ data: { enabled, fee: halalas ?? settings.delivery_fee } }),
    onSuccess: () => toast.success("حُفظت الإعدادات."),
    onError: () => saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) save.mutate();
      }}
      className={`max-w-2xl ${SURFACE}`}
    >
      <h2 className="border-b px-5 py-4 text-xl font-bold">التوصيل</h2>
      <SettingsRow
        id="delivery"
        name="استقبال طلبات التوصيل"
        detail="عند إيقافه يبقى الاستلام من الفرع فقط."
      >
        <label className="flex min-h-11 cursor-pointer items-center">
          <Switch id="delivery" dir="ltr" checked={enabled} onCheckedChange={setEnabled} />
        </label>
      </SettingsRow>
      <SettingsRow id="fee" name="رسوم التوصيل (ر.س)" detail="تُضاف على كل طلب توصيل.">
        <Input
          id="fee"
          inputMode="decimal"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          disabled={!enabled}
          aria-invalid={!valid}
          aria-describedby="fee-error"
          className="w-32 tabular-nums"
        />
        <p
          id="fee-error"
          role="alert"
          className="w-full text-sm font-semibold text-destructive empty:hidden"
        >
          {valid ? "" : "اكتب مبلغًا من 0 إلى 200 ريال."}
        </p>
      </SettingsRow>
      <div className="flex flex-wrap items-center justify-end gap-4 px-5 py-4">
        {changed && <p className="text-muted-foreground">لديك تغييرات لم تُحفظ.</p>}
        <Button
          type="submit"
          className="min-w-28"
          disabled={!valid || !changed}
          loading={save.isPending}
        >
          حفظ
        </Button>
      </div>
    </form>
  );
}
