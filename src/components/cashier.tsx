import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  Car,
  Clock,
  History,
  LayoutDashboard,
  PhoneCall,
  Plus,
  Settings as Gear,
  ShoppingBag,
  Store,
  Truck,
  Users,
  UserCog,
  Utensils,
  VolumeX,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import {
  Activity,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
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
import { CommandPalette } from "@/components/command-palette";
import { EmployeesTab } from "@/components/employees";
import { NewOrder } from "@/components/new-order";
import { NextStep, OrderPage } from "@/components/order-page";
import {
  Chips,
  ConfirmationDialog,
  EmptyState,
  Status,
  StatusBadge,
  SURFACE,
} from "@/components/panel";
import {
  AdminShell,
  ConnectionStatus,
  EmployeeMenu,
  NotificationCentre,
  type Page,
} from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Toaster } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { saveFailed, unsavedWork, useAppearance, useOnline } from "@/hooks/use-panel";
import { supabase } from "@/integrations/supabase/client";
import { splitCar, type Role } from "@/lib/admin";
import { enableSound, ring } from "@/lib/alarm";
import {
  checkStaff,
  confirmRecentPaymentsFn,
  retryRefundFn,
  setStoreOpenFn,
} from "@/lib/cashier.functions";
import {
  formatSar,
  isOwed,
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
  note: string | null;
  items: OrderLine[];
  total: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_id: string | null;
  paid_at: string;
};

const states = [
  { status: "new", name: "جديد" },
  { status: "accepted", name: "قيد التحضير" },
  { status: "ready", name: "جاهز" },
] as const;

// Admins see every page. The server checks the role again on each action.
// The first four stay in the phone's bottom bar.
const pages: (Page & { roles: Role[] })[] = [
  { value: "home", name: "الرئيسية", icon: LayoutDashboard, group: "التشغيل", roles: [] },
  {
    value: "orders",
    name: "الطلبات",
    icon: ShoppingBag,
    group: "التشغيل",
    roles: ["cashier", "agent"],
  },
  {
    value: "menu",
    name: "المنتجات",
    icon: Utensils,
    group: "التشغيل",
    roles: ["cashier", "agent"],
  },
  { value: "log", name: "السجل", icon: History, group: "التشغيل", roles: ["agent"] },
  { value: "customers", name: "العملاء", icon: Users, group: "الإدارة", roles: [] },
  { value: "employees", name: "الموظفون", icon: UserCog, group: "الإدارة", roles: [] },
  { value: "settings", name: "الإعدادات", icon: Gear, group: "الإدارة", roles: [] },
];

// The open page or order lives in the address, so the back button works and a reload keeps it.
const places = new Map<string, number>();
const onHash = (run: () => void) => {
  const change = (event: HashChangeEvent) => {
    // Read before React swaps the page: afterwards a shorter page has already moved it.
    places.set(new URL(event.oldURL).hash.slice(1), window.scrollY);
    run();
  };
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
};
const address = () => window.location.hash.slice(1);

export function Cashier() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useAppearance();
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
        <StaffGate user={session.user} />
      ) : (
        <SignIn />
      )}
      <Toaster position="top-center" dir="rtl" style={{ fontFamily: "inherit" }} />
    </>
  );
}

function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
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
    <main className="grid min-h-dvh place-items-center p-6">
      <form onSubmit={submit} className={`w-full max-w-sm space-y-5 p-6 ${SURFACE}`}>
        <div>
          <h1>
            <img
              src={logo}
              alt="حمرة وجمرة"
              width={132}
              height={146}
              className="mb-4 rounded-xl bg-white p-2"
            />
          </h1>
          <p className="text-muted-foreground">دخول الكاشير</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">البريد الإلكتروني</Label>
          <Input id="email" name="email" type="email" dir="ltr" autoComplete="username" required />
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
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="w-full">
          دخول
        </Button>
      </form>
    </main>
  );
}

function StaffGate({ user }: { user: User }) {
  const check = useServerFn(checkStaff);
  const { data, error, refetch } = useQuery({
    queryKey: ["staff", user.id],
    queryFn: () => check(),
  });
  if (data?.role) {
    const name: unknown = user.app_metadata["name"];
    return (
      <Board role={data.role} name={typeof name === "string" && name ? name : (user.email ?? "")} />
    );
  }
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

function Board({ role, name }: { role: Role; name: string }) {
  const admin = role === "admin";
  // Call center agents follow the orders. Only the branch answers them.
  const branch = role !== "agent";
  const shown = pages.filter((p) => admin || p.roles.includes(role));
  const hash = useSyncExternalStore(onHash, address, () => "");
  const opened = /^order=([\w-]+)$/.exec(hash)?.[1] ?? null;
  const home = admin ? "home" : "orders";
  const [behind, setBehind] = useState(home);
  // Behind an open order, and at an address nobody knows, the last page stays.
  const page = hash ? (shown.find((p) => p.value === hash)?.value ?? behind) : home;
  if (page !== behind) setBehind(page);
  // An open order belongs to the orders, or to the log when it was opened there.
  const marked = opened && page !== "log" ? "orders" : page;
  const [visited, setVisited] = useState([page]);
  if (!visited.includes(page)) setVisited([...visited, page]);

  const [ordering, setOrdering] = useState(false);
  const startOrder = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  // What signing out would throw away, read when the question opens.
  const [leaving, setLeaving] = useState<string[] | null>(null);
  const [logSearch, setLogSearch] = useState("");
  const client = useQueryClient();
  const goTo = (next: string) => {
    window.location.hash = next;
    window.scrollTo(0, 0);
  };

  // Back from an order, the keyboard and the list are where they were.
  const last = useRef(opened);
  // An order that was open from the start has no page of ours behind it in the history.
  const start = useRef(opened);
  useEffect(() => {
    if (!opened && last.current) {
      window.scrollTo(0, places.get(address()) ?? 0);
      document
        .querySelector<HTMLElement>(`main a[href="#order=${last.current}"]`)
        ?.focus({ preventScroll: true });
    }
    if (!opened) start.current = null;
    last.current = opened;
  }, [opened]);

  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const { data, error } = await db
        .from("orders")
        .select(
          "id, order_no, customer_name, customer_phone, fulfilment, note, items, total, status, payment_status, payment_id, paid_at",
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

  const online = useOnline();
  const [live, setLive] = useState(false);
  useEffect(() => {
    const channel = db
      .channel("orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void client.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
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

  const person = { name, role };
  const signOut = () => setLeaving(unsavedWork());
  const settings = useSettings();
  const isOpen = settings.data?.is_open;
  const view = (value: string, content: ReactNode) =>
    visited.includes(value) && (
      // Hidden, not removed: the filters and a half-typed order are there on the way back.
      <Activity key={value} mode={page === value && !opened ? "visible" : "hidden"}>
        {content}
      </Activity>
    );

  return (
    // The bell, the refunds and the live updates stay on whichever page is open.
    <AdminShell
      pages={shown}
      page={marked}
      waiting={waiting}
      person={person}
      isOpen={isOpen}
      signOut={signOut}
      title={
        !opened && page === "orders" && ordering
          ? "طلب هاتفي"
          : (shown.find((p) => p.value === marked)?.name ?? "")
      }
      action={
        opened ? null : page === "orders" && role !== "cashier" && !ordering ? (
          <Button ref={startOrder} onClick={() => setOrdering(true)}>
            <PhoneCall aria-hidden />
            طلب هاتفي جديد
          </Button>
        ) : page === "employees" ? (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            إضافة موظف
          </Button>
        ) : null
      }
      controls={
        <>
          <OpenSwitch isOpen={isOpen} viewOnly={!branch} />
          <ConnectionStatus link={!online ? "off" : live && !orders.error ? "live" : "slow"} />
          <CommandPalette
            pages={shown}
            orders={all.filter((o) => o.status !== "rejected")}
            goTo={goTo}
            {...(role === "cashier"
              ? {}
              : {
                  searchLog: (number) => {
                    setLogSearch(number);
                    goTo("log");
                  },
                })}
          />
          {branch && (
            <NotificationCentre
              sound={sound}
              turnOn={() => void enableSound().then(setSound)}
              notices={[
                ...refunds.map((o) => ({
                  id: o.id,
                  text: `الطلب ${o.order_no}: لم يُعَد المبلغ`,
                  detail: `${formatSar(o.total)} ر.س، ${o.customer_name}`,
                  urgent: true,
                })),
                ...all
                  .filter((o) => o.status === "new")
                  .map((o) => ({
                    id: o.id,
                    text: `طلب جديد ${o.order_no}`,
                    detail: `${formatSar(o.total)} ر.س، ${o.customer_name}`,
                    urgent: false,
                  })),
              ]}
            />
          )}
          <EmployeeMenu
            person={person}
            settings={shown.find((p) => p.value === "settings")}
            signOut={signOut}
          />
        </>
      }
    >
      {branch && !sound && (
        <button
          type="button"
          onClick={() => void enableSound().then(setSound)}
          className="print:hidden flex min-h-12 cursor-pointer items-center justify-center gap-2 bg-primary px-page py-2 font-bold text-primary-foreground"
        >
          <VolumeX aria-hidden className="size-5 shrink-0" />
          الصوت متوقف. اضغط هنا لتشغيل تنبيه الطلبات
        </button>
      )}
      {(!online || orders.error) && (
        <p
          role="alert"
          className="flex items-center gap-3 bg-destructive-subtle px-page py-3 font-semibold text-destructive print:hidden"
        >
          <WifiOff aria-hidden className="size-5 shrink-0" />
          {online
            ? "تعذّر تحديث الطلبات. تحقق من الإنترنت، وسنحاول مجددًا تلقائيًا."
            : "لا يوجد اتصال بالإنترنت. لن تصلك الطلبات الجديدة حتى يعود الاتصال."}
        </p>
      )}
      {branch && refunds.map((o) => <RefundAlert key={o.id} order={o} />)}
      {/* The bell is a sound only. This says the same to a screen reader. */}
      <p role="status" className="sr-only">
        {waiting ? `طلبات جديدة تنتظر: ${waiting}` : ""}
      </p>
      <main id="main" tabIndex={-1} className="flex-1 p-page outline-none print:p-0">
        {opened && (
          <OrderPage
            key={opened}
            id={opened}
            viewOnly={!branch}
            back={marked}
            fromHere={start.current !== opened}
          />
        )}
        {view(
          "orders",
          ordering ? (
            <NewOrder
              back={() => {
                setOrdering(false);
                // The button that was pressed is gone, so the keyboard goes to the one in its place.
                setTimeout(() => startOrder.current?.focus());
              }}
            />
          ) : (
            <OrderList
              orders={orders.data}
              error={orders.error}
              retry={() => void orders.refetch()}
              now={orders.dataUpdatedAt}
              viewOnly={!branch}
            />
          ),
        )}
        {view("log", <OrderLogTab key={logSearch} role={role} search={logSearch} />)}
        {view("menu", <MenuTab role={role} />)}
        {view("home", <DashboardTab />)}
        {view("customers", <CustomersTab />)}
        {view("employees", <EmployeesTab adding={adding} setAdding={setAdding} />)}
        {view(
          "settings",
          settings.data ? (
            <SettingsTab settings={settings.data} />
          ) : (
            <Status error={settings.error} retry={() => void settings.refetch()} />
          ),
        )}
      </main>
      <ConfirmationDialog
        open={leaving !== null}
        setOpen={(open) => !open && setLeaving(null)}
        title="تسجيل الخروج؟"
        description={
          leaving?.length
            ? "لديك عمل لم يُحفظ، وتسجيل الخروج يحذفه:"
            : branch
              ? "يتوقف تنبيه الطلبات الجديدة على هذا الجهاز."
              : "تحتاج كلمة المرور للدخول مرة أخرى."
        }
        confirm={leaving?.length ? "تجاهل وتسجيل الخروج" : "تسجيل الخروج"}
        onConfirm={() => void supabase.auth.signOut()}
      >
        {leaving?.length ? (
          <ul className="list-disc space-y-1 ps-5 font-semibold">
            {leaving.map((work) => (
              <li key={work}>{work}</li>
            ))}
          </ul>
        ) : null}
      </ConfirmationDialog>
    </AdminShell>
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

function OpenSwitch({ isOpen, viewOnly }: { isOpen: boolean | undefined; viewOnly: boolean }) {
  const client = useQueryClient();
  const save = useServerFn(setStoreOpenFn);
  const [stopping, setStopping] = useState(false);
  const change = useMutation({
    mutationFn: (isOpen: boolean) => save({ data: { isOpen } }),
    onError: () => saveFailed(),
    onSettled: () => client.invalidateQueries({ queryKey: ["settings"] }),
  });
  const open = change.isPending ? change.variables : isOpen;
  if (viewOnly)
    return open === undefined ? null : (
      <p className="me-auto font-semibold">
        {open ? "الفرع يستقبل الطلبات" : "الفرع أوقف الطلبات"}
      </p>
    );
  return (
    <>
      <label className="me-auto flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap font-semibold @4xl:me-2">
        <Switch
          dir="ltr"
          checked={open ?? false}
          disabled={open === undefined || change.isPending}
          onCheckedChange={(next) => (next ? change.mutate(true) : setStopping(true))}
        />
        <span>
          {open ? "نستقبل" : "أوقفنا"}
          <span className="@max-md:sr-only"> الطلبات</span>
        </span>
      </label>
      <ConfirmationDialog
        open={stopping}
        setOpen={setStopping}
        title="إيقاف استقبال الطلبات؟"
        description="لا يستطيع العملاء الطلب من التطبيق حتى تعيد التشغيل. الطلبات الحالية لا تتأثر."
        confirm="إيقاف الاستقبال"
        onConfirm={() => change.mutate(false)}
      />
    </>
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
      className="print:hidden flex flex-wrap items-center gap-3 border-b bg-destructive-subtle px-page py-3 text-destructive"
    >
      <p className="font-semibold">
        الطلب {order.order_no} مرفوض ولم يُعَد مبلغه ({formatSar(order.total)} ر.س) للعميل بعد.
      </p>
      <Button variant="destructive" loading={run.isPending} onClick={() => run.mutate()}>
        إعادة محاولة الاسترداد
      </Button>
    </div>
  );
}

/** Every open order in one list: new ones first, then the longest waiting. */
function OrderList({
  orders,
  error,
  retry,
  now,
  viewOnly,
}: {
  orders: Order[] | undefined;
  error: unknown;
  retry: () => void;
  now: number;
  viewOnly: boolean;
}) {
  const [only, setOnly] = useState<OrderStatus | "all">("all");
  const open = states.flatMap(({ status }) => orders?.filter((o) => o.status === status) ?? []);
  const list = open.filter((o) => only === "all" || o.status === only);
  return (
    <section aria-label="الطلبات المفتوحة" className="space-y-4">
      <Chips
        label="حالة الطلب"
        value={only}
        pick={setOnly}
        options={[{ status: "all" as const, name: "الكل" }, ...states].map(({ status, name }) => {
          const count =
            status === "all" ? open.length : open.filter((o) => o.status === status).length;
          // A filter must not hide that an order is waiting for an answer.
          return { value: status, name, count, urgent: status === "new" && count > 0 };
        })}
      />
      {!orders ? (
        <Status error={error} retry={retry} />
      ) : list.length === 0 ? (
        only === "all" ? (
          <EmptyState icon={ShoppingBag} title="لا توجد طلبات مفتوحة">
            يظهر الطلب الجديد هنا فور وصوله، دون تحديث الصفحة.
          </EmptyState>
        ) : (
          <EmptyState icon={ShoppingBag} title="لا توجد طلبات بهذه الحالة">
            اضغط «الكل» لترى بقية الطلبات.
          </EmptyState>
        )
      ) : (
        <ul className={`divide-y ${SURFACE}`}>
          {list.map((order) => (
            <OrderRow key={order.id} order={order} now={now} viewOnly={viewOnly} />
          ))}
        </ul>
      )}
    </section>
  );
}

const minutesSince = (time: string, now: number) =>
  Math.max(0, Math.floor((now - Date.parse(time)) / 60_000));
// shortcut: one limit for every order; make it a setting when the branch asks for its own.
const LONG_WAIT = 20;
const span = (minutes: number) =>
  minutes < 60 ? `${minutes} د` : `${Math.floor(minutes / 60)} س ${minutes % 60} د`;

function OrderRow({ order, now, viewOnly }: { order: Order; now: number; viewOnly: boolean }) {
  const time = new Date(order.paid_at).toLocaleTimeString("ar-SA-u-nu-latn", {
    hour: "numeric",
    minute: "2-digit",
  });
  const { toCar, note } = splitCar(order.note);
  const DeliveryIcon = order.fulfilment === "delivery" ? Truck : Store;
  const state = states.find((s) => s.status === order.status);
  const waited = minutesSince(order.paid_at, now);
  // A ready order waits for its customer, not for the kitchen.
  const long = order.status !== "ready" && waited >= LONG_WAIT;

  return (
    <li className="relative flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-muted/50">
      {/* The link covers the whole row. Only the button sits above it. */}
      <a
        href={`#order=${order.id}`}
        aria-label={`الطلب ${order.order_no}، ${state?.name}، ${order.customer_name}`}
        className="min-h-11 min-w-0 flex-1 basis-72 space-y-1 rounded-md after:absolute after:inset-0"
      >
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-xl font-bold tabular-nums">{order.order_no}</span>
          <StatusBadge status={order.status}>{state?.name}</StatusBadge>
          <span className="font-semibold">{order.customer_name}</span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <DeliveryIcon aria-hidden className="size-4" />
            {order.fulfilment === "delivery" ? "توصيل" : "استلام"}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 tabular-nums ${
              long
                ? "rounded-full bg-destructive-subtle px-2.5 py-0.5 font-bold text-destructive"
                : "text-muted-foreground"
            }`}
          >
            <Clock aria-hidden className="size-4" />
            {long ? `ينتظر منذ ${span(waited)}` : `${time}، منذ ${span(waited)}`}
          </span>
        </span>
        <span className="block">
          {order.items.map((line, i) => {
            const extra = [...line.choices, line.note].filter(Boolean).join("، ");
            return (
              <span key={i}>
                {i > 0 && "، "}
                {line.quantity}× {line.name}
                {extra && <span className="text-muted-foreground"> ({extra})</span>}
              </span>
            );
          })}
        </span>
        {note && <span className="block font-semibold">ملاحظة: {note}</span>}
        {toCar && (
          <span className="flex items-center gap-2 font-bold text-brand">
            <Car aria-hidden className="size-5 shrink-0" />
            {toCar}
          </span>
        )}
      </a>
      <span className="tabular-nums">
        <span className="block text-lg font-bold">{formatSar(order.total)} ر.س</span>
        {isOwed(order) ? (
          <span className="flex items-center gap-1.5 font-bold text-money-owed">
            <Banknote aria-hidden className="size-4" />
            لم يُدفع
          </span>
        ) : (
          <span className="text-muted-foreground">مدفوع</span>
        )}
      </span>
      {!viewOnly && <NextStep order={order} inList className="relative ms-auto" />}
    </li>
  );
}
