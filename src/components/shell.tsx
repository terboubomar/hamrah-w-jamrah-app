// The frame around every page: side menu, top bar and the phone's bottom bar.
import {
  Bell,
  BellRing,
  ChevronLeft,
  CircleUserRound,
  Ellipsis,
  LogOut,
  PanelRight,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import logo from "@/assets/logo.svg";
import { StatusIndicator } from "@/components/panel";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  clearFailures,
  toServerTime,
  useAppearance,
  useFailures,
  useMedia,
  useNow,
  type Appearance,
} from "@/hooks/use-panel";
import { roleNames, type Role } from "@/lib/admin";
import { ring } from "@/lib/alarm";
import {
  formatSpan,
  linkState,
  noticesOf,
  type Notice,
  type Operations,
  type QueueOrder,
} from "@/lib/operations";
import { store, stored } from "@/lib/storage";

export type Page = { value: string; name: string; icon: LucideIcon; group: string };
export type Person = { name: string; role: Role };
type Nav = { pages: Page[]; page: string; waiting: number };

const Count = ({ count, className = "" }: { count: number; className?: string }) => (
  <span
    className={`min-w-5 rounded-full bg-primary px-1.5 text-center text-xs font-bold leading-5 tabular-nums text-primary-foreground ${className}`}
  >
    {count}
  </span>
);

const top = () => window.scrollTo(0, 0);

export function AdminShell({
  title,
  action,
  controls,
  fill = false,
  children,
  ...nav
}: Nav & {
  person: Person;
  isOpen: boolean | undefined;
  signOut: () => void;
  title: string;
  action?: ReactNode;
  controls: ReactNode;
  /** The page is as high as the screen, and its panes scroll by themselves. */
  fill?: boolean;
  children: ReactNode;
}) {
  // A tablet starts with the narrow menu. Whoever presses the button decides after that.
  const desktop = useMedia("(min-width: 80rem)");
  const [choice, setChoice] = useState(() => stored("menu"));
  const wide = choice === "wide" || (choice !== "narrow" && desktop);
  const toggle = () => {
    const next = wide ? "narrow" : "wide";
    store("menu", next);
    setChoice(next);
  };
  return (
    <div className="min-h-dvh md:flex">
      <a
        href="#main"
        // Only moves the focus: the address holds the open page.
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main")?.focus();
        }}
        className="fixed start-3 top-3 z-50 -translate-y-20 rounded-lg bg-popover px-4 py-3 font-semibold shadow-float focus:translate-y-0"
      >
        انتقل إلى المحتوى
      </a>
      <AdminSidebar {...nav} wide={wide} />
      <div
        className={`flex min-w-0 flex-1 flex-col pb-20 @container md:pb-0 print:pb-0 ${
          fill ? "h-dvh overflow-hidden print:h-auto print:overflow-visible" : ""
        }`}
      >
        <AdminHeader title={title} action={action} wide={wide} toggle={toggle}>
          {controls}
        </AdminHeader>
        {children}
      </div>
      <MobileNav {...nav} />
    </div>
  );
}

function AdminSidebar({
  pages,
  page,
  waiting,
  person,
  isOpen,
  signOut,
  wide,
}: Nav & { person: Person; isOpen: boolean | undefined; signOut: () => void; wide: boolean }) {
  const groups = [...new Set(pages.map((p) => p.group))];
  const row = `flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg transition-colors active:opacity-75 ${wide ? "px-3" : "justify-center"}`;
  const label = wide ? "min-w-0 truncate" : "sr-only";
  const link = ({ value, name, icon: Icon }: Page) => (
    <li key={value}>
      <a
        href={`#${value}`}
        onClick={top}
        aria-current={page === value ? "page" : undefined}
        title={wide ? undefined : name}
        className={`relative ${row} ${
          page === value
            ? "bg-sidebar-accent font-bold text-sidebar-accent-foreground"
            : "font-semibold hover:bg-accent"
        }`}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        <span className={label}>{name}</span>
        {value === "orders" && waiting > 0 && (
          <>
            <Count count={waiting} className={wide ? "ms-auto" : "absolute end-1 top-0.5"} />
            <span className="sr-only">جديد</span>
          </>
        )}
      </a>
    </li>
  );
  return (
    <aside
      className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] md:flex print:hidden ${
        wide ? "w-62" : "w-18"
      }`}
    >
      <div className={`flex items-center gap-3 px-3 pb-3 pt-4 ${wide ? "" : "justify-center"}`}>
        {/* The logo keeps its own colours, so it always sits on white. */}
        <img src={logo} alt="" width={wide ? 56 : 48} className="rounded-lg bg-white p-1" />
        <div className={label}>
          <p className="text-lg font-bold">حمرة وجمرة</p>
          {isOpen !== undefined && (
            <StatusIndicator
              tone={isOpen ? "good" : "bad"}
              className="whitespace-nowrap text-muted-foreground"
            >
              {isOpen ? "الفرع مفتوح للطلبات" : "الطلبات متوقفة"}
            </StatusIndicator>
          )}
        </div>
      </div>
      <nav aria-label="صفحات اللوحة" className="flex-1 space-y-4 overflow-y-auto p-3">
        {groups.map((group) => (
          <div key={group}>
            {wide && groups.length > 1 && (
              <p aria-hidden className="mb-1 px-3 text-xs font-semibold text-muted-foreground">
                {group}
              </p>
            )}
            <ul aria-label={group} className="space-y-1">
              {pages.filter((p) => p.group === group).map(link)}
            </ul>
          </div>
        ))}
      </nav>
      <div className="space-y-1 border-t p-3">
        <div
          className={`flex items-center gap-3 py-1 ${wide ? "px-3" : "justify-center"}`}
          title={wide ? undefined : `${person.name}، ${roleNames[person.role]}`}
        >
          <CircleUserRound aria-hidden className="size-7 shrink-0 text-muted-foreground" />
          <div className={label}>
            {/* An email without a name must lose its end, not its start. */}
            <p dir="auto" className="truncate text-right font-semibold">
              {person.name}
            </p>
            <p className="text-sm text-muted-foreground">{roleNames[person.role]}</p>
          </div>
        </div>
        <button
          type="button"
          title={wide ? undefined : "تسجيل الخروج"}
          onClick={signOut}
          className={`${row} font-semibold hover:bg-accent`}
        >
          <LogOut aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
          <span className={label}>تسجيل الخروج</span>
        </button>
      </div>
    </aside>
  );
}

function AdminHeader({
  title,
  action,
  wide,
  toggle,
  children,
}: {
  title: string;
  action?: ReactNode;
  wide: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  return (
    <header className="material z-20 flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-page py-3 @4xl:sticky @4xl:top-0 @4xl:min-h-18 print:hidden">
      <Button
        variant="ghost"
        size="icon"
        className="-ms-2 max-md:hidden"
        aria-label={wide ? "تصغير القائمة" : "توسيع القائمة"}
        title={wide ? "تصغير القائمة" : "توسيع القائمة"}
        aria-expanded={wide}
        onClick={toggle}
      >
        <PanelRight aria-hidden className="!size-5" />
      </Button>
      <PageHeader title={title} action={action} />
      <div className="flex flex-1 flex-wrap items-center gap-1 @4xl:justify-end">{children}</div>
    </header>
  );
}

/** The page's name and its one main action. Under the controls when the bar is narrow. */
const PageHeader = ({ title, action }: { title: string; action?: ReactNode }) => (
  <div className="order-last flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 @4xl:order-none @4xl:w-auto">
    <h1 className="text-3xl font-bold">{title}</h1>
    {action}
  </div>
);

/** At most five places to go. The rest wait behind «المزيد». */
function MobileNav({ pages, page, waiting }: Nav) {
  const [more, setMore] = useState(false);
  const fits = pages.length <= 5;
  const first = fits ? pages : pages.slice(0, 4);
  const rest = fits ? [] : pages.slice(4);
  const inRest = rest.some((p) => p.value === page);
  const look = (on: boolean) =>
    `relative flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-semibold transition-colors active:opacity-75 ${
      on ? "bg-brand-subtle text-brand" : "text-muted-foreground"
    }`;
  return (
    <nav
      aria-label="صفحات اللوحة"
      className="material fixed inset-x-0 bottom-0 z-20 border-t p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden print:hidden"
    >
      <ul className="grid auto-cols-fr grid-flow-col gap-1">
        {first.map(({ value, name, icon: Icon }) => (
          <li key={value}>
            <a
              href={`#${value}`}
              onClick={top}
              aria-current={page === value ? "page" : undefined}
              className={look(page === value)}
            >
              <Icon aria-hidden className="size-6" />
              {name}
              {value === "orders" && waiting > 0 && (
                <>
                  <Count count={waiting} className="absolute start-[calc(50%+6px)] top-0.5" />
                  <span className="sr-only">جديد</span>
                </>
              )}
            </a>
          </li>
        ))}
        {rest.length > 0 && (
          <li>
            <Sheet open={more} onOpenChange={setMore}>
              <SheetTrigger aria-current={inRest ? "true" : undefined} className={look(inRest)}>
                <Ellipsis aria-hidden className="size-6" />
                المزيد
              </SheetTrigger>
              <SheetContent side="bottom" dir="rtl" className="p-3 pb-8">
                <SheetHeader className="px-3 pb-2 pt-2">
                  <SheetTitle>المزيد</SheetTitle>
                  <SheetDescription className="sr-only">بقية صفحات اللوحة</SheetDescription>
                </SheetHeader>
                <ul>
                  {rest.map(({ value, name, icon: Icon }) => (
                    <li key={value}>
                      <a
                        href={`#${value}`}
                        onClick={() => {
                          top();
                          setMore(false);
                        }}
                        aria-current={page === value ? "page" : undefined}
                        className={`flex min-h-13 items-center gap-3 rounded-lg px-3 font-semibold ${
                          page === value ? "bg-brand-subtle text-brand" : "hover:bg-accent"
                        }`}
                      >
                        <Icon aria-hidden className="size-5" />
                        <span className="flex-1">{name}</span>
                        <ChevronLeft aria-hidden className="size-5 text-muted-foreground" />
                      </a>
                    </li>
                  ))}
                </ul>
              </SheetContent>
            </Sheet>
          </li>
        )}
      </ul>
    </nav>
  );
}

const links = {
  live: { tone: "good", name: "متصل" },
  weak: { tone: "warning", name: "الاتصال ضعيف" },
  again: { tone: "warning", name: "جارٍ إعادة الاتصال" },
  stale: { tone: "bad", name: "بيانات قديمة" },
  off: { tone: "bad", name: "غير متصل" },
} as const;

/** How fresh the orders are, and which part is missing when they are not. */
export function ConnectionStatus({
  online,
  live,
  failed,
  updatedAt,
  took,
  retry,
}: {
  online: boolean;
  live: boolean;
  failed: boolean;
  /** This device's time of the last good answer. 0 before the first one. */
  updatedAt: number;
  took: number;
  retry: () => void;
}) {
  const now = useNow();
  const age = updatedAt ? Math.max(0, now - toServerTime(updatedAt)) : 0;
  const link = linkState({ online, live, failed, age, took });
  const { tone, name } = links[link];
  const since = formatSpan(Math.floor(age / 1000));
  const parts = [
    ["الإنترنت", online, online ? "متصل" : "منقطع"],
    ["الخادم", !failed && online, failed || !online ? "لا يرد" : took > 3000 ? "بطيء" : "يرد"],
    ["وصول الطلب فورًا", live && online, live && online ? "يعمل" : "متوقف، نحدّث كل 30 ثانية"],
  ] as const;
  return (
    <>
      {/* Only the state is announced. The seconds would never stop talking. */}
      <span role="status" className="sr-only">
        {name}
      </span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            aria-label={`حالة الاتصال: ${name}`}
            className={`px-2 ${link === "live" ? "@max-4xl:hidden" : ""}`}
          >
            <StatusIndicator tone={tone} className="whitespace-nowrap font-semibold tabular-nums">
              {link === "stale" ? (
                <>
                  <span className="@max-3xl:hidden">آخر تحديث </span>منذ {since}
                </>
              ) : (
                <span className={link === "off" ? "" : "@max-md:sr-only"}>{name}</span>
              )}
            </StatusIndicator>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          dir="rtl"
          aria-label="حالة الاتصال"
          collisionPadding={12}
          className="w-[min(20rem,calc(100vw-1.5rem))] space-y-3 p-4"
        >
          <h2 className="text-lg font-bold">{name}</h2>
          <dl className="space-y-2">
            {parts.map(([part, good, text]) => (
              <div key={part} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{part}</dt>
                <dd>
                  <StatusIndicator tone={good ? "good" : "bad"} className="font-semibold">
                    {text}
                  </StatusIndicator>
                </dd>
              </div>
            ))}
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">آخر تحديث للطلبات</dt>
              <dd className="text-sm font-semibold tabular-nums">
                {updatedAt ? `منذ ${since}` : "لم يصل بعد"}
              </dd>
            </div>
          </dl>
          <Button variant="outline" className="w-full" onClick={retry}>
            تحديث الآن
          </Button>
        </PopoverContent>
      </Popover>
    </>
  );
}

export type AlertChoices = {
  sound: boolean;
  turnOn: () => void;
  delays: boolean;
  setDelays: (on: boolean) => void;
};

/** On this device only. New orders and money that was not returned cannot be switched off. */
export function AlertSettings({ sound, turnOn, delays, setDelays }: AlertChoices) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-11 items-center gap-2">
        {sound ? (
          <Volume2 aria-hidden className="size-5 text-success" />
        ) : (
          <VolumeX aria-hidden className="size-5 text-destructive" />
        )}
        <span className="flex-1 font-semibold">{sound ? "الصوت يعمل" : "الصوت متوقف"}</span>
        <Button variant="ghost" className="text-brand" onClick={sound ? ring : turnOn}>
          {sound ? "تجربة الصوت" : "تشغيل"}
        </Button>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
        تنبيه تأخر التحضير
        <Switch dir="ltr" checked={delays} onCheckedChange={setDelays} />
      </label>
    </div>
  );
}

/** What waits for an answer now, what failed, and the bell's sound. */
export function NotificationCentre({
  orders,
  ops,
  extra,
  show,
  ...alerts
}: {
  orders: QueueOrder[];
  ops: Operations;
  /** About the branch or the connection, not about one order. */
  extra: Notice[];
  /** Shows a group of orders in the list. */
  show: (only: NonNullable<Notice["only"]>) => void;
} & AlertChoices) {
  const [open, setOpen] = useState(false);
  const now = useNow(5000);
  const failures = useFailures();
  const notices = [...extra, ...noticesOf(orders, now, ops, alerts.delays)];
  const count = notices.length + failures.length;
  const Icon = count ? BellRing : Bell;
  const look = "block min-h-11 w-full rounded-lg px-3 py-2 text-start";
  const text = (n: Pick<Notice, "text" | "detail" | "urgent">) => (
    <>
      <span className={`block font-semibold tabular-nums ${n.urgent ? "text-destructive" : ""}`}>
        {n.text}
      </span>
      <span className="block text-sm text-muted-foreground">{n.detail}</span>
    </>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count ? `التنبيهات، ${count} تنتظرك` : "التنبيهات"}
          title="التنبيهات"
        >
          <Icon aria-hidden className="!size-5" />
          {count > 0 && <Count count={count} className="absolute end-0 top-0" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        dir="rtl"
        aria-label="التنبيهات"
        align="end"
        collisionPadding={12}
        className="w-[min(22rem,calc(100vw-1.5rem))] p-2"
      >
        <h2 className="px-3 py-2 text-lg font-bold">التنبيهات</h2>
        {count === 0 ? (
          <p className="px-3 pb-3 text-muted-foreground">لا يوجد طلب ينتظر ردك.</p>
        ) : (
          <ul className="max-h-[50vh] overflow-y-auto">
            {notices.map((n) => (
              <li key={n.id}>
                {n.order ? (
                  <a
                    href={`#order=${n.order}`}
                    onClick={() => setOpen(false)}
                    className={`${look} hover:bg-accent`}
                  >
                    {text(n)}
                  </a>
                ) : n.only ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      show(n.only!);
                    }}
                    className={`${look} cursor-pointer hover:bg-accent`}
                  >
                    {text(n)}
                  </button>
                ) : (
                  <div className={look}>{text(n)}</div>
                )}
              </li>
            ))}
            {failures.map((f) => (
              <li key={`failed-${f.id}`} className={look}>
                {text({
                  text: f.text,
                  detail: `منذ ${formatSpan(Math.max(0, Math.floor((now - toServerTime(f.at)) / 1000)))}`,
                  urgent: true,
                })}
              </li>
            ))}
          </ul>
        )}
        {failures.length > 0 && (
          <Button variant="ghost" className="w-full" onClick={clearFailures}>
            مسح ما لم يُحفظ
          </Button>
        )}
        <div className="mt-1 border-t px-3 pt-2">
          <AlertSettings {...alerts} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

const appearances: Record<Appearance, string> = {
  system: "مثل الجهاز",
  light: "فاتح",
  dark: "داكن",
};

export function EmployeeMenu({
  person,
  settings,
  signOut,
}: {
  person: Person;
  /** Only for staff who can open the settings. */
  settings: Page | undefined;
  signOut: () => void;
}) {
  const [appearance, setAppearance] = useAppearance();
  return (
    // Not modal: that hides the page, with its focusable links, from a screen reader.
    <DropdownMenu dir="rtl" modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="حسابي" title="حسابي">
          <CircleUserRound aria-hidden className="!size-6" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={12} className="w-64">
        <DropdownMenuLabel>
          <span dir="auto" className="block truncate text-right text-base">
            {person.name}
          </span>
          <span className="font-normal text-muted-foreground">{roleNames[person.role]}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel id="appearance" className="text-muted-foreground">
          المظهر
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          aria-labelledby="appearance"
          value={appearance}
          onValueChange={(next) => setAppearance(next as Appearance)}
        >
          {Object.entries(appearances).map(([value, name]) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {settings && (
          <DropdownMenuItem asChild>
            <a href={`#${settings.value}`} onClick={top}>
              <settings.icon aria-hidden />
              {settings.name}
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={signOut}>
          <LogOut aria-hidden className="rtl:-scale-x-100" />
          تسجيل الخروج
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
