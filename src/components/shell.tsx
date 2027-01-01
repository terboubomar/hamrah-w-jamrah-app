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
  Wifi,
  WifiOff,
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
import { useAppearance, useMedia, type Appearance } from "@/hooks/use-panel";
import { roleNames, type Role } from "@/lib/admin";
import { ring } from "@/lib/alarm";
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
  children,
  ...nav
}: Nav & {
  person: Person;
  isOpen: boolean | undefined;
  signOut: () => void;
  title: string;
  action?: ReactNode;
  controls: ReactNode;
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
      <div className="flex min-w-0 flex-1 flex-col pb-20 @container md:pb-0 print:pb-0">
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
  live: { tone: "good", name: "متصل", icon: Wifi },
  slow: { tone: "warning", name: "يعيد الاتصال", icon: Wifi },
  off: { tone: "bad", name: "غير متصل", icon: WifiOff },
} as const;

/** live: orders arrive at once. slow: the list still refreshes every 30 seconds. */
export function ConnectionStatus({ link }: { link: keyof typeof links }) {
  const { tone, name } = links[link];
  return (
    <p
      role="status"
      className={`px-2 font-semibold ${link === "live" ? "@max-4xl:sr-only" : "@max-md:sr-only"}`}
    >
      <StatusIndicator tone={tone} className="whitespace-nowrap">
        {name}
      </StatusIndicator>
    </p>
  );
}

type Notice = { id: string; text: string; detail: string; urgent: boolean };

/** What waits for an answer now, and the bell's sound. Nothing here is kept after it is answered. */
export function NotificationCentre({
  notices,
  sound,
  turnOn,
}: {
  notices: Notice[];
  sound: boolean;
  turnOn: () => void;
}) {
  const [open, setOpen] = useState(false);
  const Icon = notices.length ? BellRing : Bell;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={notices.length ? `التنبيهات، ${notices.length} تنتظرك` : "التنبيهات"}
          title="التنبيهات"
        >
          <Icon aria-hidden className="!size-5" />
          {notices.length > 0 && <Count count={notices.length} className="absolute end-0 top-0" />}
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
        {notices.length === 0 ? (
          <p className="px-3 pb-3 text-muted-foreground">لا يوجد طلب ينتظر ردك.</p>
        ) : (
          <ul className="max-h-[50vh] overflow-y-auto">
            {notices.map((n) => (
              <li key={n.id}>
                <a
                  href={`#order=${n.id}`}
                  onClick={() => setOpen(false)}
                  className="block min-h-11 rounded-lg px-3 py-2 hover:bg-accent"
                >
                  <span className={`block font-semibold ${n.urgent ? "text-destructive" : ""}`}>
                    {n.text}
                  </span>
                  <span className="block text-sm text-muted-foreground">{n.detail}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1 flex items-center gap-2 border-t px-3 pt-2">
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
