import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  BellRing,
  Car,
  History,
  LayoutDashboard,
  LogOut,
  Phone,
  PhoneCall,
  Settings as Gear,
  ShoppingBag,
  Store,
  Truck,
  Users,
  UserCog,
  Utensils,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import logo from "@/assets/logo.svg";
import {
  CustomersTab,
  DashboardTab,
  MenuTab,
  OrderLogTab,
  SettingsTab,
  type StoreSettings,
} from "@/components/admin";
import { EmployeesTab } from "@/components/employees";
import { NewOrder } from "@/components/new-order";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/admin";
import { enableSound, ring } from "@/lib/alarm";
import {
  checkStaff,
  confirmRecentPaymentsFn,
  moveOrderFn,
  retryRefundFn,
  setStoreOpenFn,
} from "@/lib/cashier.functions";
import {
  formatSar,
  isOwed,
  TO_CAR,
  type OrderLine,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/orders";

// The generated types know these tables only after Lovable applies database/schema.sql.
const db = supabase as unknown as SupabaseClient;

type Order = {
  id: string;
  order_no: number;
  customer_name: string;
  customer_phone: string;
  fulfilment: "pickup" | "delivery";
  delivery_address: string | null;
  note: string | null;
  items: OrderLine[];
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_id: string | null;
  ready_minutes: number | null;
  paid_at: string;
};

const columns: { status: OrderStatus; title: string; empty: string }[] = [
  { status: "new", title: "طلبات جديدة", empty: "لا توجد طلبات جديدة" },
  { status: "accepted", title: "قيد التحضير", empty: "لا يوجد طلب قيد التحضير" },
  { status: "ready", title: "جاهزة للاستلام", empty: "لا يوجد طلب جاهز" },
];
const readyOptions = [10, 15, 20, 30, 45];
const rejectReasons = ["صنف غير متوفر", "الفرع مزدحم", "الفرع على وشك الإغلاق"];
const noShowReasons = ["لم يحضر العميل", "ألغاه العميل"];

// Admins see every page. The server checks the role again on each action.
const pages: { value: string; name: string; icon: LucideIcon; roles: Role[] }[] = [
  { value: "home", name: "الرئيسية", icon: LayoutDashboard, roles: [] },
  { value: "orders", name: "الطلبات", icon: ShoppingBag, roles: ["cashier", "agent"] },
  { value: "log", name: "السجل", icon: History, roles: ["agent"] },
  { value: "menu", name: "المنتجات", icon: Utensils, roles: ["cashier", "agent"] },
  { value: "customers", name: "العملاء", icon: Users, roles: [] },
  { value: "employees", name: "الموظفون", icon: UserCog, roles: [] },
  { value: "settings", name: "الإعدادات", icon: Gear, roles: [] },
];

export function Cashier() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <>
      {session === undefined ? (
        <Message title="جارٍ التحميل" />
      ) : session ? (
        <StaffGate userId={session.user.id} />
      ) : (
        <SignIn />
      )}
      <Toaster position="top-center" dir="rtl" style={{ fontFamily: "inherit" }} />
    </>
  );
}

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-screen place-content-center gap-4 p-6 text-center">
      <h1 className="text-xl font-bold">{title}</h1>
      {children}
    </main>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    void enableSound();
    const { error: failed } = await supabase.auth.signInWithPassword({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (failed) setError("البريد أو كلمة المرور غير صحيحة.");
    setBusy(false);
  }
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-xl bg-card p-6">
        <div>
          <h1>
            <img src={logo} alt="حمرة وجمرة" width={132} height={146} className="mb-4" />
          </h1>
          <p className="text-muted-foreground">دخول الكاشير</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">البريد الإلكتروني</Label>
          <Input
            id="email"
            name="email"
            type="email"
            dir="ltr"
            autoComplete="username"
            required
            className="h-11"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">كلمة المرور</Label>
          <Input
            id="password"
            name="password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            className="h-11"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="h-12 w-full text-base">
          {busy ? "جارٍ الدخول" : "دخول"}
        </Button>
      </form>
    </main>
  );
}

function StaffGate({ userId }: { userId: string }) {
  const check = useServerFn(checkStaff);
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", userId],
    queryFn: () => check(),
  });
  if (data?.role) return <Board role={data.role} />;
  if (error)
    return (
      <Message title="تعذّر الاتصال بالخادم">
        <Button onClick={() => void refetch()}>إعادة المحاولة</Button>
      </Message>
    );
  if (!data) return <Message title="جارٍ التحميل" />;
  return (
    <Message title="هذا الحساب غير مضاف كموظف">
      <Button onClick={() => void supabase.auth.signOut()}>تسجيل الخروج</Button>
    </Message>
  );
}

function Board({ role }: { role: Role }) {
  const admin = role === "admin";
  // Call center agents follow the orders. Only the branch answers them.
  const branch = role !== "agent";
  const shown = pages.filter((p) => admin || p.roles.includes(role));
  const [ordering, setOrdering] = useState(false);
  const [page, setPage] = useState(admin ? "home" : "orders");
  const client = useQueryClient();
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select(
          "id, order_no, customer_name, customer_phone, fulfilment, delivery_address, note, items, total, status, payment_status, payment_id, ready_minutes, paid_at",
        )
        .or(
          "and(status.in.(new,accepted,ready),payment_status.eq.paid),and(status.eq.rejected,payment_status.in.(paid,refund_failed))",
        )
        .order("paid_at");
      if (error) throw error;
      return data as Order[];
    },
    // Realtime is the fast path. This catches anything missed while the connection was down.
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

  const confirmRecentPayments = useServerFn(confirmRecentPaymentsFn);
  useQuery({
    queryKey: ["recent-payments"],
    queryFn: async () => {
      const result = await confirmRecentPayments();
      if (result.paid) void client.invalidateQueries({ queryKey: ["orders"] });
      return result;
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

  useEffect(() => {
    const channel = db
      .channel("orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void client.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe();
    return () => void db.removeChannel(channel);
  }, [client]);

  const all = orders.data ?? [];
  const waiting = all.filter((o) => o.status === "new").length;
  const refunds = all.filter((o) => o.status === "rejected");

  const [sound, setSound] = useState(false);
  useEffect(() => {
    void enableSound().then(setSound);
  }, []);
  // Keeps ringing until every new order is answered.
  useEffect(() => {
    if (!waiting || !sound || !branch) return;
    ring();
    const timer = setInterval(ring, 4000);
    return () => clearInterval(timer);
  }, [waiting, sound, branch]);
  useEffect(() => {
    document.title = waiting ? `(${waiting}) طلب جديد` : "كاشير حمرة وجمرة";
  }, [waiting]);

  return (
    // The bell, the refunds and the live updates stay on whichever page is open.
    <Tabs
      dir="rtl"
      value={page}
      onValueChange={(next) => {
        setPage(next);
        window.scrollTo(0, 0);
      }}
      className="min-h-screen lg:flex"
    >
      <aside className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-e lg:border-t-0 lg:p-3">
        <img
          src={logo}
          alt=""
          width={72}
          height={80}
          className="mx-auto mb-5 mt-2 hidden lg:block"
        />
        <TabsList
          aria-label="صفحات اللوحة"
          className="flex h-auto w-full rounded-none bg-transparent p-1 lg:flex-col lg:gap-1 lg:p-0"
        >
          {shown.map(({ value, name, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="relative min-h-14 min-w-0 flex-auto flex-col gap-1 px-0 text-xs font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none lg:min-h-11 lg:w-full lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-base"
            >
              <Icon aria-hidden className="size-5" />
              {name}
              {value === "orders" && waiting > 0 && (
                <span className="absolute start-[calc(50%+6px)] top-0.5 min-w-5 rounded-full bg-foreground px-1.5 text-center text-xs font-bold leading-5 tabular-nums text-background lg:static lg:ms-auto">
                  {waiting}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="flex min-h-16 flex-wrap items-center gap-x-4 bg-card px-5 py-2">
          <h1 className="text-xl font-bold">
            {page === "orders" && ordering
              ? "طلب هاتفي"
              : shown.find((p) => p.value === page)?.name}
          </h1>
          <div className="ms-auto flex items-center gap-1">
            <OpenSwitch viewOnly={!branch} />
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label="تسجيل الخروج"
              title="تسجيل الخروج"
              onClick={() => void supabase.auth.signOut()}
            >
              <LogOut aria-hidden className="size-5 rtl:-scale-x-100" />
            </Button>
          </div>
        </header>
        {branch && !sound && (
          <button
            type="button"
            onClick={() => void enableSound().then(setSound)}
            className="flex min-h-12 items-center justify-center gap-2 bg-primary px-4 py-2 font-bold text-primary-foreground"
          >
            <VolumeX aria-hidden className="size-5" />
            الصوت متوقف. اضغط هنا لتشغيل تنبيه الطلبات
          </button>
        )}
        {orders.error && (
          <p
            role="alert"
            className="bg-destructive px-5 py-3 font-semibold text-destructive-foreground"
          >
            تعذّر تحديث الطلبات. تحقق من الإنترنت، وسنحاول مجددًا تلقائيًا.
          </p>
        )}
        {branch && refunds.map((o) => <RefundAlert key={o.id} order={o} />)}
        <main className="flex-1 p-5">
          {/* Stays in place behind the other pages, so a half-typed phone order is not lost. */}
          <TabsContent value="orders" forceMount className="mt-0 data-[state=inactive]:hidden">
            {ordering ? (
              <NewOrder back={() => setOrdering(false)} />
            ) : (
              <>
                {role !== "cashier" && (
                  <Button className="mb-4 h-11" onClick={() => setOrdering(true)}>
                    <PhoneCall aria-hidden className="size-5" />
                    طلب هاتفي جديد
                  </Button>
                )}
                <div className="grid gap-5 lg:grid-cols-3">
                  {columns.map(({ status, title, empty }) => {
                    const list = all.filter((o) => o.status === status);
                    return (
                      <section key={status} aria-label={title}>
                        <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
                          {status === "new" && list.length > 0 && (
                            <BellRing aria-hidden className="size-5 text-primary" />
                          )}
                          {title}
                          <span className="tabular-nums text-muted-foreground">{list.length}</span>
                        </h2>
                        {list.length === 0 ? (
                          <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">
                            {orders.isPending ? "جارٍ التحميل" : empty}
                          </p>
                        ) : (
                          <ul className="space-y-3">
                            {list.map((order) => (
                              <OrderCard key={order.id} order={order} viewOnly={!branch} />
                            ))}
                          </ul>
                        )}
                      </section>
                    );
                  })}
                </div>
              </>
            )}
          </TabsContent>
          {(admin || !branch) && (
            <TabsContent value="log" className="mt-0">
              <OrderLogTab role={role} />
            </TabsContent>
          )}
          <TabsContent value="menu" className="mt-0">
            <MenuTab role={role} />
          </TabsContent>
          {admin && (
            <>
              <TabsContent value="home" className="mt-0">
                <DashboardTab />
              </TabsContent>
              <TabsContent value="customers" className="mt-0">
                <CustomersTab />
              </TabsContent>
              <TabsContent value="employees" className="mt-0">
                <EmployeesTab />
              </TabsContent>
              <TabsContent value="settings" className="mt-0">
                <Settings />
              </TabsContent>
            </>
          )}
        </main>
      </div>
    </Tabs>
  );
}

function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: async () => {
      const { data, error } = await db
        .from("store_settings")
        .select("is_open, delivery_enabled, delivery_fee")
        .single();
      if (error) throw error;
      return data as StoreSettings;
    },
  });
}

function Settings() {
  const { data, error } = useSettings();
  if (data) return <SettingsTab settings={data} />;
  return (
    <p className="p-10 text-center text-muted-foreground">
      {error ? "تعذّر التحميل. تحقق من الإنترنت." : "جارٍ التحميل"}
    </p>
  );
}

function OpenSwitch({ viewOnly }: { viewOnly: boolean }) {
  const client = useQueryClient();
  const save = useServerFn(setStoreOpenFn);
  const { data } = useSettings();
  const change = useMutation({
    mutationFn: (isOpen: boolean) => save({ data: { isOpen } }),
    onError: () => toast.error("لم يُحفظ التغيير. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  const open = change.isPending ? change.variables : data?.is_open;
  if (viewOnly)
    return open === undefined ? null : (
      <p className="font-semibold">{open ? "الفرع يستقبل الطلبات" : "الفرع أوقف الطلبات"}</p>
    );
  return (
    <label className="flex min-h-11 items-center gap-3 font-semibold">
      <Switch
        dir="ltr"
        checked={open ?? false}
        disabled={open === undefined || change.isPending}
        onCheckedChange={(next) => change.mutate(next)}
      />
      {open ? "نستقبل الطلبات" : "الطلبات متوقفة"}
    </label>
  );
}

function RefundAlert({ order }: { order: Order }) {
  const client = useQueryClient();
  const retry = useServerFn(retryRefundFn);
  const run = useMutation({
    mutationFn: () => retry({ data: { id: order.id } }),
    onSuccess: ({ refunded }) =>
      refunded ? toast.success("أُعيد المبلغ للعميل.") : toast.error("لم يكتمل الاسترداد."),
    onError: () => toast.error("لم يكتمل الاسترداد."),
    onSettled: () => client.invalidateQueries({ queryKey: ["orders"] }),
  });
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 bg-destructive px-5 py-3 text-destructive-foreground"
    >
      <p className="font-semibold">
        الطلب {order.order_no} مرفوض ولم يُعَد مبلغه ({formatSar(order.total)} ر.س) للعميل بعد.
      </p>
      <Button
        variant="secondary"
        className="h-11"
        disabled={run.isPending}
        onClick={() => run.mutate()}
      >
        {run.isPending ? "جارٍ الاسترداد" : "إعادة محاولة الاسترداد"}
      </Button>
    </div>
  );
}

function OrderCard({ order, viewOnly }: { order: Order; viewOnly: boolean }) {
  const client = useQueryClient();
  const move = useServerFn(moveOrderFn);
  const [rejecting, setRejecting] = useState(false);
  const run = useMutation({
    mutationFn: (data: Parameters<typeof move>[0]["data"]) => move({ data }),
    onSuccess: (result, data) => {
      if (data.to !== "rejected") return;
      if (owed) toast.success(`أُلغي الطلب ${order.order_no}. لم يُدفع شيء.`);
      else if (result.refunded) toast.success(`رُفض الطلب ${order.order_no} وأُعيد المبلغ.`);
      else toast.error(`رُفض الطلب ${order.order_no}، لكن الاسترداد لم يكتمل.`);
    },
    onError: () => toast.error("لم يُحفظ التغيير. ربما حدّثه جهاز آخر."),
    onSettled: () => client.invalidateQueries({ queryKey: ["orders"] }),
  });
  const time = new Date(order.paid_at).toLocaleTimeString("ar-SA-u-nu-latn", {
    hour: "numeric",
    minute: "2-digit",
  });
  // The app starts the note with this line when the order goes out to a car.
  const [first = "", ...rest] = order.note?.split("\n") ?? [];
  const toCar = first.startsWith(TO_CAR) ? first : null;
  const note = toCar ? rest.join("\n") : order.note;
  const owed = isOwed(order);
  const DeliveryIcon = order.fulfilment === "delivery" ? Truck : Store;

  return (
    <li className="space-y-3 rounded-xl bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-2xl font-bold tabular-nums">{order.order_no}</h3>
        <span className="text-muted-foreground">{time}</span>
      </div>
      <ul className="space-y-1.5 border-y py-3 text-lg">
        {order.items.map((line, i) => (
          <li key={i} className="flex gap-2">
            <span className="font-bold tabular-nums text-primary">{line.quantity}×</span>
            <span>
              {line.name}
              {line.choices.length > 0 && (
                <span className="block text-base text-muted-foreground">
                  {line.choices.join("، ")}
                </span>
              )}
              {line.note && (
                <span className="mt-1 block rounded-md bg-muted px-2 py-1 text-base font-semibold">
                  ملاحظة: {line.note}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {toCar && (
        <p className="flex items-center gap-2 rounded-lg bg-primary p-3 text-lg font-bold text-primary-foreground">
          <Car aria-hidden className="size-6 shrink-0" />
          {toCar}
        </p>
      )}
      {note && <p className="rounded-lg bg-muted p-3 font-semibold">ملاحظة: {note}</p>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold">{order.customer_name}</span>
        <a
          href={`tel:${order.customer_phone}`}
          className="inline-flex min-h-11 items-center gap-1.5 underline"
        >
          <Phone aria-hidden className="size-4" />
          <span dir="ltr">{order.customer_phone}</span>
        </a>
        <span className="inline-flex items-center gap-1.5">
          <DeliveryIcon aria-hidden className="size-4" />
          {order.fulfilment === "delivery" ? "توصيل" : "استلام من الفرع"}
        </span>
        {!owed && (
          <span className="ms-auto font-bold tabular-nums">{formatSar(order.total)} ر.س مدفوع</span>
        )}
      </div>
      {owed && (
        <p className="flex items-center gap-2 rounded-lg bg-foreground p-3 text-lg font-bold tabular-nums text-background">
          <Banknote aria-hidden className="size-6 shrink-0" />
          لم يُدفع. حصّل {formatSar(order.total)} ر.س عند الاستلام
        </p>
      )}
      {order.delivery_address && <Address text={order.delivery_address} />}

      {!viewOnly && order.status === "new" && (
        <div className="space-y-2">
          <p className="font-semibold">قبول الطلب، ويكون جاهزًا خلال:</p>
          <div className="grid grid-cols-5 gap-2">
            {readyOptions.map((minutes) => (
              <Button
                key={minutes}
                className="h-12 px-1 text-base"
                disabled={run.isPending}
                aria-label={`قبول، جاهز خلال ${minutes} دقيقة`}
                onClick={() => run.mutate({ to: "accepted", id: order.id, readyMinutes: minutes })}
              >
                {minutes} د
              </Button>
            ))}
          </div>
        </div>
      )}
      {!viewOnly && order.status === "accepted" && (
        <Button
          className="h-12 w-full text-base"
          disabled={run.isPending}
          onClick={() => run.mutate({ to: "ready", id: order.id })}
        >
          الطلب جاهز
        </Button>
      )}
      {!viewOnly && order.status === "ready" && (
        <Button
          className="h-12 w-full text-base"
          disabled={run.isPending}
          onClick={() => run.mutate({ to: "collected", id: order.id })}
        >
          {order.fulfilment === "delivery"
            ? "سُلّم للمندوب"
            : owed
              ? `استلمه ودفع ${formatSar(order.total)} ر.س`
              : "استلمه العميل"}
        </Button>
      )}
      {!viewOnly && (order.status !== "ready" || owed) && (
        <Button
          variant="ghost"
          className="h-11 w-full text-destructive hover:text-destructive"
          disabled={run.isPending}
          onClick={() => setRejecting(true)}
        >
          {order.status === "ready" ? "إلغاء الطلب" : "رفض الطلب"}
        </Button>
      )}

      <AlertDialog open={rejecting} onOpenChange={setRejecting}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="sm:text-start">
            <AlertDialogTitle>
              {order.status === "ready" ? "إلغاء" : "رفض"} الطلب {order.order_no}؟
            </AlertDialogTitle>
            <AlertDialogDescription>
              {owed ? "لم يدفع العميل شيئًا." : `سيُعاد ${formatSar(order.total)} ر.س للعميل.`} لا
              يمكن التراجع. اختر السبب:
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            {(order.status === "ready" ? noShowReasons : rejectReasons).map((reason) => (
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
    </li>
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
