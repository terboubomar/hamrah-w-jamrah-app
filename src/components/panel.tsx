// The panel's own building blocks. Plain controls (button, input, switch) are in ui/.
import * as RadioGroup from "@radix-ui/react-radio-group";
import {
  BellRing,
  ChefHat,
  CircleCheck,
  CircleX,
  PackageCheck,
  Search,
  TrendingDown,
  TrendingUp,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { useState, type ComponentProps, type FormEvent, type ReactNode } from "react";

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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useMedia, useUnsavedWarning } from "@/hooks/use-panel";
import type { OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

/** A solid white block. Money, orders, forms and tables always sit on one. */
export const SURFACE = "rounded-xl bg-card shadow-card";

export function SectionHeader({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <h2 className="text-xl font-bold">{title}</h2>
      {detail !== undefined && <span className="tabular-nums text-muted-foreground">{detail}</span>}
      {children && <div className="ms-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

const statusLook: Record<OrderStatus, { icon: LucideIcon; look: string }> = {
  new: { icon: BellRing, look: "bg-status-new-subtle text-status-new" },
  accepted: { icon: ChefHat, look: "bg-status-accepted-subtle text-status-accepted" },
  ready: { icon: PackageCheck, look: "bg-status-ready-subtle text-status-ready" },
  collected: { icon: CircleCheck, look: "bg-status-done-subtle text-status-done" },
  rejected: { icon: CircleX, look: "bg-status-rejected-subtle text-status-rejected" },
};

/** An order's state: an icon and words, never the colour alone. */
export function StatusBadge({ status, children }: { status: OrderStatus; children: ReactNode }) {
  const { icon: Icon, look } = statusLook[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${look}`}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </span>
  );
}

const dots = { good: "bg-success", warning: "bg-warning", bad: "bg-destructive" };

export function StatusIndicator({
  tone,
  children,
  className = "",
}: {
  tone: keyof typeof dots;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm ${className}`}>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dots[tone]}`} />
      {children}
    </span>
  );
}

export function MetricCard({
  icon: Icon,
  label,
  value,
  unit,
  now,
  before,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  unit?: string;
  now: number;
  before: number;
}) {
  // Nothing to compare with in the first days.
  const change = before ? Math.round(((now - before) / before) * 100) : null;
  const Trend = change && change < 0 ? TrendingDown : TrendingUp;
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-x-4 px-5 py-4 @xl:flex-col @xl:items-start @xl:justify-start ${SURFACE}`}
    >
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon aria-hidden className="size-5 shrink-0" />
        {label}
      </dt>
      <dd className="text-figure font-bold tabular-nums">
        {value}
        {unit && <span className="ms-1.5 text-base font-semibold">{unit}</span>}
      </dd>
      {change !== null && (
        <dd
          className={`flex items-center gap-1 text-sm tabular-nums @max-xl:w-full ${
            change > 0 ? "text-money-up" : change < 0 ? "text-money-down" : "text-muted-foreground"
          }`}
        >
          {change !== 0 && <Trend aria-hidden className="size-4 shrink-0" />}
          {change === 0 ? "مثل السابقة" : `${change > 0 ? "أعلى" : "أقل"} ${Math.abs(change)}%`}
        </dd>
      )}
    </div>
  );
}

type Column<T> = {
  name: string;
  cell: (row: T) => ReactNode;
  /** On a narrow screen order 2 and up go to the next line. */
  className?: string;
  /** Shows the column's name beside the value on a narrow screen, where there is no heading row. */
  labelled?: boolean;
};

/** A table that becomes a list when its space is narrow. The roles keep it a table for a screen reader. */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
}: {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
}) {
  return (
    <table
      role="table"
      aria-label={label}
      className={`w-full text-start @max-3xl:block ${SURFACE}`}
    >
      <thead role="rowgroup" className="@max-3xl:sr-only">
        <tr role="row">
          {columns.map((c) => (
            <th
              key={c.name}
              role="columnheader"
              scope="col"
              className="border-b px-4 py-3 text-start text-sm font-semibold text-muted-foreground"
            >
              {c.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="@max-3xl:block">
        {rows.map((row) => (
          <tr
            key={rowKey(row)}
            role="row"
            className="relative border-b transition-colors last:border-b-0 @max-3xl:after:order-1 @max-3xl:after:w-full hover:bg-muted/50 @max-3xl:flex @max-3xl:min-h-14 @max-3xl:flex-wrap @max-3xl:items-center @max-3xl:gap-x-3 @max-3xl:gap-y-1 @max-3xl:px-4 @max-3xl:py-3"
          >
            {columns.map((c) => (
              <td
                key={c.name}
                role="cell"
                className={cn("@3xl:h-14 @3xl:px-4 @3xl:py-2", c.className)}
              >
                {c.labelled && (
                  <span aria-hidden className="text-muted-foreground @3xl:hidden">
                    {c.name}:{" "}
                  </span>
                )}
                {c.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const FilterBar = ({ children, ...props }: ComponentProps<"div">) => (
  <div className={`flex flex-wrap items-center gap-3 p-4 ${SURFACE}`} {...props}>
    {children}
  </div>
);

/** One filter out of a row of filters. The row scrolls sideways on a phone. */
export function Chips<T extends string>({
  label,
  value,
  pick,
  options,
  compact = false,
}: {
  label: string;
  value: T | null;
  pick: (value: T) => void;
  /** Wraps instead of scrolling, so none of the filters is out of sight. */
  compact?: boolean;
  options: { value: T; name: string; count?: number; urgent?: boolean }[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={
        compact
          ? "flex flex-wrap gap-1.5"
          : "-mx-page flex gap-2 overflow-x-auto px-page py-1 [scrollbar-width:none] @3xl:flex-wrap"
      }
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => pick(o.value)}
          className={`min-h-11 shrink-0 cursor-pointer rounded-full font-semibold transition-colors active:opacity-75 ${compact ? "px-3 text-sm" : "px-4"} ${
            value === o.value
              ? "bg-foreground text-background"
              : o.urgent
                ? "bg-primary text-primary-foreground"
                : "bg-card shadow-card hover:bg-accent"
          }`}
        >
          {o.name}
          {o.count !== undefined && <span className="tabular-nums"> {o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** One choice out of a few, as a segmented control. */
export function Segments<T extends string>({
  label,
  showLabel = false,
  value,
  pick,
  options,
  wrap = false,
  className = "",
}: {
  label: string;
  /** Two beside each other, for long names. */
  wrap?: boolean;
  showLabel?: boolean;
  value: T;
  pick: (value: T) => void;
  options: { value: T; name: string; off?: boolean }[];
  className?: string;
}) {
  return (
    <div className={`space-y-2 ${className}`}>
      {showLabel && (
        <p aria-hidden className="text-sm font-medium leading-none">
          {label}
        </p>
      )}
      <RadioGroup.Root
        dir="rtl"
        aria-label={label}
        value={value}
        onValueChange={(next) => pick(next as T)}
        className={`grid gap-1 rounded-lg bg-secondary p-1 ${wrap ? "grid-cols-2" : "auto-cols-fr grid-flow-col"}`}
      >
        {options.map((option) => (
          <RadioGroup.Item
            key={option.value}
            value={option.value}
            disabled={option.off ?? false}
            className="min-h-11 cursor-pointer whitespace-nowrap rounded-md px-3 font-semibold transition-colors disabled:cursor-not-allowed disabled:text-muted-foreground disabled:line-through data-[state=checked]:bg-card data-[state=checked]:shadow-card"
          >
            {option.name}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </div>
  );
}

export function SearchInput({
  label,
  className = "",
  ...props
}: { label: string } & ComponentProps<"input">) {
  return (
    <div className={`relative ${className}`}>
      <Search
        aria-hidden
        className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <Input type="search" aria-label={label} placeholder={label} className="ps-11" {...props} />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={`grid justify-items-center gap-1 px-6 py-12 text-center ${SURFACE}`}>
      <Icon aria-hidden strokeWidth={1.5} className="mb-2 size-9 text-muted-foreground" />
      <p className="text-lg font-bold">{title}</p>
      {children && <p className="max-w-prose text-muted-foreground">{children}</p>}
    </div>
  );
}

export function ErrorState({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className={`grid justify-items-center gap-3 px-6 py-12 ${SURFACE}`}>
      <WifiOff aria-hidden strokeWidth={1.5} className="size-9 text-muted-foreground" />
      <p className="text-lg font-bold">تعذّر التحميل. تحقق من الإنترنت.</p>
      <Button onClick={retry}>إعادة المحاولة</Button>
    </div>
  );
}

export const LoadingSkeleton = () => (
  <div role="status" className="space-y-3">
    <span className="sr-only">جارٍ التحميل</span>
    {[0, 1, 2, 3].map((row) => (
      <Skeleton key={row} className="h-20 rounded-xl bg-secondary" />
    ))}
  </div>
);

/** What a page shows until its data is here. */
export const Status = ({ error, retry }: { error: unknown; retry: () => void }) =>
  error ? <ErrorState retry={retry} /> : <LoadingSkeleton />;

export function ConfirmationDialog({
  open,
  setOpen,
  title,
  description,
  confirm,
  onConfirm,
  cancel = "إلغاء",
  more,
  busy = false,
  children,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  title: string;
  description: string;
  /** Left out when the children are the choices. */
  confirm?: string;
  onConfirm?: () => void;
  cancel?: string;
  /** A third way out, next to the other two. */
  more?: ReactNode;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancel}</AlertDialogCancel>
          {confirm && (
            <Button
              variant={more ? "ghost" : "destructive"}
              className={more ? "text-destructive hover:text-destructive" : ""}
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onConfirm?.();
              }}
            >
              {confirm}
            </Button>
          )}
          {more}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A form beside the page, or over it on a phone. Asks before typed changes are thrown away. */
export function DetailPanel({
  title,
  description,
  close,
  onSubmit,
  footer,
  dirty = false,
  children,
}: {
  title: string;
  description: ReactNode;
  close: () => void;
  /** For changes made with buttons. Typing is noticed by itself. */
  dirty?: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  footer: (leave: () => void) => ReactNode;
  children: ReactNode;
}) {
  const wide = useMedia("(min-width: 40rem)");
  const [changed, setChanged] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const unsaved = changed || dirty;
  useUnsavedWarning(unsaved, `تعديل: ${title}`);
  const leave = () => (unsaved ? setLeaving(true) : close());
  return (
    <>
      <Sheet open onOpenChange={(open) => !open && leave()}>
        <SheetContent
          dir="rtl"
          side={wide ? "left" : "bottom"}
          className="flex max-h-dvh flex-col p-0"
        >
          <form
            className="flex min-h-0 flex-1 flex-col"
            onChange={() => setChanged(true)}
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit(event);
            }}
          >
            <SheetHeader className="px-5 pb-4 pe-14 pt-5">
              <SheetTitle>{title}</SheetTitle>
              <SheetDescription className="text-base">{description}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-1">{children}</div>
            <div className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              {footer(leave)}
            </div>
          </form>
        </SheetContent>
      </Sheet>
      <ConfirmationDialog
        open={leaving}
        setOpen={setLeaving}
        title="تجاهل التغييرات؟"
        description="لم تُحفظ التغييرات التي كتبتها."
        confirm="تجاهل"
        onConfirm={close}
        cancel="متابعة التعديل"
      />
    </>
  );
}

/** One setting: its name, what it does, then its control. */
export const SettingsRow = ({
  id,
  name,
  detail,
  children,
}: {
  id: string;
  name: string;
  detail?: ReactNode;
  children: ReactNode;
}) => (
  <div className="relative flex flex-wrap items-center gap-x-5 gap-y-2 overflow-x-clip border-b px-5 py-4 last:border-b-0">
    <div className="min-w-0 flex-1 basis-52">
      <label htmlFor={id} className="font-semibold">
        {name}
      </label>
      {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
    </div>
    {children}
  </div>
);
