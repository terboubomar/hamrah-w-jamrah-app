import { CalendarDays, ChevronDown, GitCompareArrows } from "lucide-react";
import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { arSA } from "react-day-picker/locale";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useMedia } from "@/hooks/use-panel";
import {
  businessDate,
  comparisons,
  dateName,
  daysBetween,
  presetRange,
  presets,
  rangeName,
  resolve,
  shortDate,
  type Comparison,
  type Period,
  type Preset,
  type Range,
} from "@/lib/period";

// The calendar works with this device's midnights. Only the year, month and day go in and out.
const toDay = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const fromDay = (day: Date) =>
  `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

/** What is picked so far. */
type Days = { from?: string | undefined; to?: string | undefined };

const arabic = {
  ...arSA,
  // Months of the Gregorian calendar with the digits the panel uses.
  code: "ar-SA-u-nu-latn-ca-gregory",
};
const inArabic = (day: Date, options: Intl.DateTimeFormatOptions) =>
  day.toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", options);

function RangeCalendar({
  value,
  pick,
  now,
}: {
  value: Days;
  pick: (range: Days) => void;
  now: number;
}) {
  const today = toDay(businessDate(now));
  const selected: DateRange | undefined = value.from
    ? { from: toDay(value.from), to: value.to ? toDay(value.to) : undefined }
    : undefined;
  return (
    <Calendar
      dir="rtl"
      mode="range"
      locale={arabic}
      weekStartsOn={0}
      today={today}
      endMonth={today}
      disabled={{ after: today }}
      defaultMonth={selected?.to ?? selected?.from ?? today}
      selected={selected}
      onDayClick={(day) => {
        const date = fromDay(day);
        // The first press starts a range, the second ends it, a third starts again.
        if (!value.from || value.to) pick({ from: date });
        else if (date < value.from) pick({ from: date, to: value.from });
        else pick({ from: value.from, to: date });
      }}
      formatters={{
        formatCaption: (day) => inArabic(day, { month: "long", year: "numeric" }),
        formatWeekdayName: (day) => inArabic(day, { weekday: "short" }).replace("ال", ""),
        formatDay: (day) => String(day.getDate()),
      }}
      labels={{
        labelDayButton: (day) => inArabic(day, { dateStyle: "full" }),
        labelNext: () => "الشهر التالي",
        labelPrevious: () => "الشهر السابق",
      }}
      className="mx-auto p-0 [--cell-size:2.75rem]"
    />
  );
}

const option = (on: boolean) =>
  `min-h-11 cursor-pointer rounded-lg px-3 text-start font-semibold transition-colors ${
    on ? "bg-foreground text-background" : "hover:bg-accent"
  }`;

/** A popover beside its button, or a sheet from below on a phone. */
function Drop({
  trigger,
  title,
  open,
  setOpen,
  children,
  className,
}: {
  trigger: React.ReactNode;
  title: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  children: React.ReactNode;
  className: string;
}) {
  const wide = useMedia("(min-width: 48rem)");
  return wide ? (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        dir="rtl"
        align="start"
        aria-label={title}
        className={`max-h-(--radix-popover-content-available-height) overflow-y-auto ${className}`}
      >
        {children}
      </PopoverContent>
    </Popover>
  ) : (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="bottom" dir="rtl" className="max-h-dvh overflow-y-auto p-5">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">{title}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

/** The period every report shares, and what it is compared with. Nothing changes before «تطبيق». */
export function PeriodPicker({
  period,
  setPeriod,
  now,
  compared = true,
}: {
  period: Period;
  setPeriod: (period: Period) => void;
  now: number;
  /** Off where there is nothing to compare. */
  compared?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [draft, setDraft] = useState<Days & { preset: Preset | null }>(period);
  const [other, setOther] = useState<Days>({});
  const [kind, setKind] = useState<Comparison>(period.compare);
  const { range, before } = resolve(period, now);

  const show = (next: boolean) => {
    if (next) setDraft({ preset: period.preset, from: period.from, to: period.to });
    setOpen(next);
  };
  const showOther = (next: boolean) => {
    if (next) {
      setKind(period.compare);
      setOther({ from: period.compareFrom, to: period.compareTo });
    }
    setComparing(next);
  };
  const ends = draft.to ?? draft.from;
  const long = draft.from && ends ? daysBetween(draft.from, ends) > 731 : false;
  const apply = () => {
    if (!draft.from || !ends || long) return;
    setPeriod({ ...period, preset: draft.preset, from: draft.from, to: ends });
    setOpen(false);
  };
  const otherEnds = other.to ?? other.from;
  const otherReady =
    kind !== "custom" ||
    Boolean(other.from && otherEnds && daysBetween(other.from, otherEnds) <= 731);
  const applyOther = () => {
    const { compareFrom: _from, compareTo: _to, ...rest } = period;
    setPeriod({
      ...rest,
      compare: kind,
      ...(kind === "custom" && { compareFrom: other.from!, compareTo: otherEnds! }),
    });
    setComparing(false);
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Drop
        open={open}
        setOpen={show}
        title="اختر الفترة"
        className="w-[38rem] max-w-[94vw]"
        trigger={
          <Button variant="outline" className="h-auto min-h-11 whitespace-normal py-1.5 text-start">
            <CalendarDays aria-hidden />
            <span>
              {period.preset ? `${presets[period.preset]} ` : ""}
              <span className={period.preset ? "font-normal text-muted-foreground" : ""}>
                {range.from === range.to
                  ? shortDate(range.from)
                  : period.preset
                    ? `${shortDate(range.from)} إلى ${shortDate(range.to)}`
                    : rangeName(range)}
              </span>
            </span>
            <ChevronDown aria-hidden />
          </Button>
        }
      >
        <div className="gap-5 md:flex">
          <div
            role="group"
            aria-label="فترات جاهزة"
            className="grid grid-cols-2 gap-1 max-md:mb-4 md:w-44 md:shrink-0 md:grid-cols-1"
          >
            {(Object.keys(presets) as Preset[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={draft.preset === p}
                onClick={() => setDraft({ preset: p, ...presetRange(p, now) })}
                className={option(draft.preset === p)}
              >
                {presets[p]}
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p aria-live="polite" className="mb-3 min-h-13">
              <span className="block text-sm text-muted-foreground">
                {draft.preset ? presets[draft.preset] : "فترة مخصصة"}
              </span>
              <span className="font-semibold tabular-nums">
                {!draft.from
                  ? "اختر يوم البداية"
                  : !draft.to
                    ? `من ${dateName(draft.from)}، اختر يوم النهاية`
                    : rangeName({ from: draft.from, to: draft.to })}
              </span>
            </p>
            {/* A preset shows its own month. */}
            <RangeCalendar
              key={draft.preset ?? "own"}
              value={draft}
              pick={(r) => setDraft({ preset: null, from: r.from, to: r.to })}
              now={now}
            />
            {long && (
              <p role="alert" className="mt-2 font-semibold text-destructive">
                أطول فترة سنتان.
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          <Button onClick={apply} disabled={!draft.from || long}>
            تطبيق
          </Button>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            إلغاء
          </Button>
          <Button
            variant="ghost"
            className="ms-auto"
            onClick={() => setDraft({ preset: "last7", ...presetRange("last7", now) })}
          >
            إعادة الضبط
          </Button>
        </div>
      </Drop>
      {compared && (
        <Drop
          open={comparing}
          setOpen={showOther}
          title="قارن مع"
          className="w-88 max-w-[94vw]"
          trigger={
            <Button
              variant="outline"
              className="h-auto min-h-11 whitespace-normal py-1.5 text-start"
            >
              <GitCompareArrows aria-hidden />
              <span>
                {before ? "مقارنة مع " : comparisons.none}
                {before && (
                  <span className="font-normal text-muted-foreground">
                    {before.range.from === before.range.to
                      ? dateName(before.range.from)
                      : `${shortDate(before.range.from)} إلى ${shortDate(before.range.to)}`}
                  </span>
                )}
              </span>
              <ChevronDown aria-hidden />
            </Button>
          }
        >
          <div role="group" aria-label="قارن مع" className="grid gap-1">
            {(Object.keys(comparisons) as Comparison[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={kind === c}
                onClick={() => setKind(c)}
                className={option(kind === c)}
              >
                {comparisons[c]}
              </button>
            ))}
          </div>
          {kind === "custom" && (
            <div className="mt-4">
              <p aria-live="polite" className="mb-2 font-semibold tabular-nums">
                {!other.from
                  ? "اختر يوم البداية"
                  : !other.to
                    ? `من ${dateName(other.from)}، اختر يوم النهاية`
                    : rangeName({ from: other.from, to: other.to })}
              </p>
              <RangeCalendar value={other} pick={setOther} now={now} />
            </div>
          )}
          <div className="mt-4 flex gap-2 border-t pt-4">
            <Button onClick={applyOther} disabled={!otherReady}>
              تطبيق
            </Button>
            <Button variant="secondary" onClick={() => setComparing(false)}>
              إلغاء
            </Button>
          </div>
        </Drop>
      )}
    </div>
  );
}
