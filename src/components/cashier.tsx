import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ChartNoAxesColumn,
  CreditCard,
  History,
  LayoutDashboard,
  PhoneCall,
  Plus,
  ReceiptText,
  Settings as Gear,
  ShoppingBag,
  Users,
  UserCog,
  Utensils,
  VolumeX,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import {
  Activity,
  lazy,
  Suspense,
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
import { atClock, BranchControl, branchText } from "@/components/branch-control";
import { CommandPalette } from "@/components/command-palette";
import { EmployeesTab } from "@/components/employees";
import { NewOrder } from "@/components/new-order";
import { DeviceAlerts, OperationsSettings } from "@/components/operations-settings";
import { OrderPage, RetryRefund } from "@/components/order-page";
import { Divider, OrderQueue, useShare } from "@/components/order-queue";
import { ConfirmationDialog, LoadingSkeleton, Status, SURFACE } from "@/components/panel";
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
import {
  saveFailed,
  setServerTime,
  toServerTime,
  unsavedWork,
  useAppearance,
  useNow,
  useOnline,
  useWide,
} from "@/hooks/use-panel";
import { address, onHash, places, returnToPlace, top } from "@/hooks/use-place";
import { supabase } from "@/integrations/supabase/client";
import type { Role } from "@/lib/admin";
import { enableSound, ring } from "@/lib/alarm";
import { checkStaff, confirmRecentPaymentsFn, setStoreOpenFn } from "@/lib/cashier.functions";
import {
  branchNow,
  noFilter,
  readOperations,
  type Notice,
  type QueueOrder,
} from "@/lib/operations";
import { formatSar } from "@/lib/orders";
import { reportsReadyFn } from "@/lib/reports.functions";
import { store, stored } from "@/lib/storage";

// The generated types know these tables only after Lovable applies database/schema.sql.
const db = supabase as unknown as SupabaseClient;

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
  { value: "reports", name: "التقارير", icon: ChartNoAxesColumn, group: "الإدارة", roles: [] },
  { value: "payments", name: "المدفوعات", icon: CreditCard, group: "الإدارة", roles: [] },
  { value: "customers", name: "العملاء", icon: Users, group: "الإدارة", roles: [] },
  { value: "employees", name: "الموظفون", icon: UserCog, group: "الإدارة", roles: [] },
  { value: "settings", name: "الإعدادات", icon: Gear, group: "الإدارة", roles: [] },
];

// Only admins open these, so a cashier never downloads them.
const Overview = lazy(() => import("@/components/overview").then((m) => ({ default: m.Overview })));
const Reports = lazy(() => import("@/components/reports").then((m) => ({ default: m.Reports })));
const Payments = lazy(() => import("@/components/finance").then((m) => ({ default: m.Payments })));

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
  const ready = useServerFn(reportsReadyFn);
  const reports = useQuery({
    queryKey: ["reports-ready"],
    queryFn: () => ready(),
    enabled: admin,
    staleTime: Infinity,
  });
  // shortcut: without database/reports.sql the two pages stay hidden and the home page is the old one.
  // Once it is applied, this check and DashboardTab can go.
  const reporting = reports.data === true;
  const shown = pages.filter(
    (p) =>
      (admin || p.roles.includes(role)) &&
      (reporting || (p.value !== "reports" && p.value !== "payments")),
  );
  // The open page or order lives in the address, so the back button works and a reload keeps it.
  const hash = useSyncExternalStore(onHash, address, () => "");
  const opened = /^order=([\w-]+)$/.exec(hash)?.[1] ?? null;
  const home = admin ? "home" : "orders";
  const [behind, setBehind] = useState(home);
  // Behind an open order, and at an address nobody knows, the last page stays.
  const page = hash
    ? (shown.find((p) => p.value === hash.split(/[/?]/)[0])?.value ?? behind)
    : home;
  if (page !== behind) setBehind(page);
  // An open order belongs to the orders, or to the list it was opened from.
  const marked =
    opened && page !== "log" && page !== "reports" && page !== "payments" ? "orders" : page;
  const [ordering, setOrdering] = useState(false);
  // Both panes fit from this width of the page itself, whatever the menu beside it takes.
  const [main, wide] = useWide(900);
  const panes = wide && marked === "orders" && !ordering;
  const [share, setShare] = useShare();
  const [filter, setFilter] = useState(noFilter);
  const front = !opened ? page : panes ? "orders" : null;
  const [visited, setVisited] = useState([page]);
  if (front && !visited.includes(front)) setVisited([...visited, front]);

  const startOrder = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  // What signing out would throw away, read when the question opens.
  const [leaving, setLeaving] = useState<string[] | null>(null);
  const [logSearch, setLogSearch] = useState("");
  const client = useQueryClient();
  const goTo = (next: string) => {
    top();
    window.location.hash = next;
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
    // From one order to another: the page behind is that order, not the list.
    else if (last.current && last.current !== opened) start.current = opened;
    last.current = opened;
  }, [opened]);
  // The reports are several pages in one, so the back button there has to find the place itself.
  useEffect(() => {
    if (page === "reports" || page === "payments" || page === "home") returnToPlace();
  }, [page, hash]);
  const closeOrder = () => {
    if (panes || start.current === opened) window.location.hash = marked;
    // Going back in the history also brings back the place in the list.
    else window.history.back();
  };
  // Another order starts at its top.
  const details = useRef<HTMLElement>(null);
  useEffect(() => {
    // Braces: Chrome's scrollTo returns a promise, and React would call it on the way out.
    details.current?.scrollTo?.(0, 0);
  }, [opened]);

  const took = useRef(0);
  const orders = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const sent = Date.now();
      const { data, error } = await db
        .from("orders")
        .select(
          "id, order_no, customer_name, customer_phone, fulfilment, note, items, total, status, payment_status, payment_id, paid_at, accepted_at, ready_at",
        )
        .or(
          "and(status.in.(new,accepted,ready),payment_status.eq.paid),and(status.eq.rejected,payment_status.in.(paid,refund_failed))",
        )
        .order("paid_at");
      if (error) throw error;
      took.current = Date.now() - sent;
      return data as QueueOrder[];
    },
    // Realtime is the fast path. This catches anything missed while the connection was down.
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

  const confirmRecentPayments = useServerFn(confirmRecentPaymentsFn);
  useQuery({
    queryKey: ["recent-payments"],
    queryFn: async () => {
      const sent = Date.now();
      const result = await confirmRecentPayments();
      setServerTime(result.now, sent, Date.now());
      if (result.paid) void client.invalidateQueries({ queryKey: ["orders"] });
      return result;
    },
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });

  const online = useOnline();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let lost = false;
    const channel = db
      .channel("orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void client.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe((status) => {
        const joined = status === "SUBSCRIBED";
        setLive(joined);
        // Whatever happened while it was away was never announced.
        if (joined && lost) void client.invalidateQueries({ queryKey: ["orders"] });
        lost = !joined;
      });
    return () => void db.removeChannel(channel);
  }, [client]);

  const all = orders.data ?? [];
  const waiting = all.filter((o) => o.status === "new").length;
  const refunds = all.filter((o) => o.status === "rejected");

  const [sound, setSound] = useState(false);
  useEffect(() => {
    void enableSound(setSound).then(setSound);
  }, []);
  const [delays, chooseDelays] = useState(() => stored("alert-delays") !== "off");
  const alerts = {
    sound,
    turnOn: () => void enableSound(setSound).then(setSound),
    delays,
    setDelays: (on: boolean) => {
      store("alert-delays", on ? "on" : "off");
      chooseDelays(on);
    },
  };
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
  const now = useNow(10_000);
  // Before database/operations.sql is applied there is only open or closed, and nowhere to keep more.
  const modes = settings.data?.branch_load !== undefined;
  const branchState = settings.data && branchNow(settings.data, now);
  const isOpen = branchState?.accepting;
  const ops = branchState?.ops ?? readOperations(null);
  const wasOpen = useRef(isOpen);
  const reopened = modes && isOpen === true && wasOpen.current === false;
  useEffect(() => {
    if (reopened && branch) toast.success("عاد الفرع لاستقبال الطلبات.");
    wasOpen.current = isOpen;
  }, [reopened, isOpen, branch]);

  const stale = orders.dataUpdatedAt > 0 && now - toServerTime(orders.dataUpdatedAt) > 75_000;
  const extra: Notice[] = [
    ...(!online || stale
      ? [
          {
            id: "link",
            text: online ? "الطلبات لم تُحدَّث" : "انقطع الإنترنت",
            detail: "ما تراه قد يكون قديمًا.",
            urgent: true,
          },
        ]
      : []),
    ...(modes && branchState && !branchState.accepting
      ? [
          {
            id: "branch",
            text: `الفرع ${branchText(branchState)}`,
            detail: branchState.reopensAt
              ? `يعود الاستقبال ${atClock(branchState.reopensAt)}`
              : "لا يعود حتى تعيد تشغيله.",
            urgent: false,
          },
        ]
      : []),
  ];
  const view = (value: string, content: ReactNode) =>
    visited.includes(value) && (
      // Hidden, not removed: the filters and a half-typed order are there on the way back.
      <Activity key={value} mode={front === value ? "visible" : "hidden"}>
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
      fill={panes}
      title={
        !opened && page === "orders" && ordering
          ? "طلب هاتفي"
          : (shown.find((p) => p.value === marked)?.name ?? "")
      }
      action={
        opened && !panes ? null : marked === "orders" && role !== "cashier" && !ordering ? (
          <Button
            ref={startOrder}
            onClick={() => {
              setOrdering(true);
              if (opened) goTo("orders");
            }}
          >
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
          {modes && settings.data ? (
            <BranchControl row={settings.data} viewOnly={!branch} />
          ) : (
            <OpenSwitch isOpen={isOpen} viewOnly={!branch} />
          )}
          <ConnectionStatus
            online={online}
            live={live}
            failed={orders.failureCount > 0 || orders.isError}
            updatedAt={orders.dataUpdatedAt}
            took={took.current}
            retry={() => {
              void orders.refetch();
              void settings.refetch();
            }}
          />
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
              orders={all}
              ops={ops}
              extra={extra}
              show={(only) => {
                setFilter({ ...noFilter, only });
                goTo("orders");
              }}
              {...alerts}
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
          onClick={alerts.turnOn}
          className="print:hidden flex shrink-0 min-h-12 cursor-pointer items-center justify-center gap-2 bg-primary px-page py-2 font-bold text-primary-foreground"
        >
          <VolumeX aria-hidden className="size-5 shrink-0" />
          الصوت متوقف. اضغط هنا لتشغيل تنبيه الطلبات
        </button>
      )}
      {(!online || orders.error) && (
        <p
          role="alert"
          className="flex shrink-0 items-center gap-3 bg-destructive-subtle px-page py-3 font-semibold text-destructive print:hidden"
        >
          <WifiOff aria-hidden className="size-5 shrink-0" />
          {online
            ? "تعذّر تحديث الطلبات. تحقق من الإنترنت، وسنحاول مجددًا تلقائيًا."
            : "لا يوجد اتصال بالإنترنت. لن تصلك الطلبات الجديدة حتى يعود الاتصال."}
        </p>
      )}
      {branch && refunds.length > 0 && (
        <div role="alert" className="max-h-36 shrink-0 overflow-y-auto print:hidden">
          {refunds.map((o) => (
            <RefundAlert key={o.id} order={o} />
          ))}
        </div>
      )}
      {/* The bell is a sound only. This says the same to a screen reader. */}
      <p role="status" className="sr-only">
        {waiting ? `طلبات جديدة تنتظر: ${waiting}` : ""}
      </p>
      <main
        id="main"
        ref={main}
        tabIndex={-1}
        className={`flex-1 outline-none print:p-0 ${panes ? "flex min-h-0" : "p-page"}`}
      >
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
            <div
              id="order-queue"
              className={panes ? "min-w-0 shrink-0" : ""}
              style={panes ? { width: `${share}%` } : undefined}
            >
              <OrderQueue
                orders={orders.data}
                error={orders.error}
                retry={() => void orders.refetch()}
                ops={ops}
                viewOnly={!branch}
                filter={filter}
                setFilter={setFilter}
                selected={panes ? opened : null}
                split={panes}
              />
            </div>
          ),
        )}
        {panes && <Divider share={share} setShare={setShare} />}
        {(opened || panes) && (
          <section
            ref={details}
            aria-label="تفاصيل الطلب"
            className={panes ? "relative min-w-0 flex-1 overflow-y-auto px-4 pt-4 @container" : ""}
          >
            {opened ? (
              <OrderPage
                key={opened}
                id={opened}
                viewOnly={!branch}
                back={marked}
                close={closeOrder}
                pane={panes}
                ops={ops}
                attributed={modes}
              />
            ) : (
              <div className="grid h-full place-content-center justify-items-center gap-2 text-muted-foreground">
                <ReceiptText aria-hidden strokeWidth={1.5} className="size-9" />
                <p className="text-lg font-semibold">اختر طلبًا لعرض التفاصيل</p>
              </div>
            )}
          </section>
        )}
        {view("log", <OrderLogTab key={logSearch} role={role} search={logSearch} />)}
        {view("menu", <MenuTab role={role} />)}
        {view(
          "home",
          reports.isPending && admin ? (
            <LoadingSkeleton />
          ) : reporting ? (
            <Suspense fallback={<LoadingSkeleton />}>
              <Overview orders={all} ops={ops} isOpen={isOpen} />
            </Suspense>
          ) : (
            <DashboardTab />
          ),
        )}
        {view(
          "reports",
          <Suspense fallback={<LoadingSkeleton />}>
            <Reports />
          </Suspense>,
        )}
        {view(
          "payments",
          <Suspense fallback={<LoadingSkeleton />}>
            <Payments />
          </Suspense>,
        )}
        {view("customers", <CustomersTab />)}
        {view("employees", <EmployeesTab adding={adding} setAdding={setAdding} />)}
        {view(
          "settings",
          settings.data ? (
            <div className="space-y-5">
              <SettingsTab settings={settings.data} />
              {modes && (
                <OperationsSettings
                  // What another device saved replaces what is shown.
                  key={JSON.stringify(settings.data.operations)}
                  saved={readOperations(settings.data.operations)}
                />
              )}
              <DeviceAlerts {...alerts} />
            </div>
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
        // Every column, because the branch modes may not be there yet. See database/operations.sql.
        .select("*")
        .single();
      if (error) throw error;
      return data as StoreSettings;
    },
    // Another device can pause the branch, and only the orders are announced live.
    refetchInterval: 30_000,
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

function RefundAlert({ order }: { order: QueueOrder }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-destructive-subtle px-page py-3 text-destructive">
      <p className="font-semibold">
        الطلب {order.order_no} مرفوض ولم يُعَد مبلغه ({formatSar(order.total)} ر.س) للعميل بعد.
      </p>
      <RetryRefund id={order.id} />
    </div>
  );
}
