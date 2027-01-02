import { z } from "zod";

// Dates of the reports. Pure code only. A business day runs from 6:00 to 5:59 in Riyadh, and it is named by the
// date it starts on. Riyadh is three hours ahead of UTC all year, so 6:00 there is 3:00 UTC.
// A date is always "2027-01-02": nothing here reads the time zone of the device.

const DAY = 24 * 60 * 60_000;
const DAY_STARTS = 3 * 60 * 60_000;

export const dateText = z
  .string()
  .regex(/^20\d\d-\d\d-\d\d$/)
  .refine((d) => iso(Date.parse(`${d}T00:00:00Z`)) === d);

const iso = (time: number) => (Number.isNaN(time) ? "" : new Date(time).toISOString().slice(0, 10));
const noon = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** When the business day of this date starts. */
export const dayStart = (date: string) => noon(date) + DAY_STARTS;
/** The business day a moment belongs to. */
export const businessDate = (time: number) => iso(time - DAY_STARTS);
export const addDays = (date: string, days: number) => iso(noon(date) + days * DAY);
export const daysBetween = (from: string, to: string) => Math.round((noon(to) - noon(from)) / DAY);
/** 0 is Sunday. */
export const weekday = (date: string) => new Date(noon(date)).getUTCDay();

/** The same day some months away. 31 March one month back is 28 or 29 February. */
export function addMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return iso(Date.UTC(year, month - 1 + months, Math.min(day, last)));
}
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const quarterStart = (date: string) => {
  const month = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
  return `${date.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
};
/** The week starts on Sunday. */
const weekStart = (date: string) => addDays(date, -weekday(date));

/** First and last business day, both included. */
export type Range = { from: string; to: string };

export const presets = {
  today: "اليوم",
  yesterday: "أمس",
  last7: "آخر 7 أيام",
  last14: "آخر 14 يومًا",
  last30: "آخر 30 يومًا",
  week: "هذا الأسبوع",
  lastWeek: "الأسبوع الماضي",
  month: "هذا الشهر",
  lastMonth: "الشهر الماضي",
  quarter: "هذا الربع",
  lastQuarter: "الربع الماضي",
  year: "هذه السنة",
} as const;
export type Preset = keyof typeof presets;

export function presetRange(preset: Preset, now: number): Range {
  const today = businessDate(now);
  const before = (start: string) => addDays(start, -1);
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: before(today), to: before(today) };
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last14":
      return { from: addDays(today, -13), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "week":
      return { from: weekStart(today), to: today };
    case "lastWeek":
      return { from: addDays(weekStart(today), -7), to: before(weekStart(today)) };
    case "month":
      return { from: monthStart(today), to: today };
    case "lastMonth":
      return { from: addMonths(monthStart(today), -1), to: before(monthStart(today)) };
    case "quarter":
      return { from: quarterStart(today), to: today };
    case "lastQuarter":
      return { from: addMonths(quarterStart(today), -3), to: before(quarterStart(today)) };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

export const comparisons = {
  previous: "الفترة السابقة",
  week: "الأسبوع السابق",
  month: "الشهر السابق",
  year: "السنة السابقة",
  custom: "فترة مخصصة",
  none: "بدون مقارنة",
} as const;
export type Comparison = keyof typeof comparisons;

/** What the address and every request carry. */
export const periodInput = z
  .object({
    preset: z.enum(Object.keys(presets) as [Preset, ...Preset[]]).nullable(),
    from: dateText,
    to: dateText,
    compare: z.enum(Object.keys(comparisons) as [Comparison, ...Comparison[]]),
    compareFrom: dateText.optional(),
    compareTo: dateText.optional(),
  })
  .refine((p) => p.from <= p.to && daysBetween(p.from, p.to) <= 731)
  .refine(
    (p) =>
      p.compare !== "custom" ||
      (p.compareFrom !== undefined &&
        p.compareTo !== undefined &&
        p.compareFrom <= p.compareTo &&
        daysBetween(p.compareFrom, p.compareTo) <= 731),
  );
export type Period = z.infer<typeof periodInput>;

/** Half open: `from` is in, `to` is not. */
export type Span = { from: number; to: number };

export type Resolved = {
  range: Range;
  /** Ends now when the period is still running. */
  span: Span;
  /** The period has hours that have not come yet. */
  running: boolean;
  before: { range: Range; span: Span; cut: boolean } | null;
};

function rangeBefore(p: Period): Range | null {
  const length = daysBetween(p.from, p.to) + 1;
  switch (p.compare) {
    case "none":
      return null;
    case "custom":
      return { from: p.compareFrom!, to: p.compareTo! };
    case "week":
      return { from: addDays(p.from, -7), to: addDays(p.to, -7) };
    case "month":
      return { from: addMonths(p.from, -1), to: endBefore(p, -1) };
    case "year":
      return { from: addMonths(p.from, -12), to: endBefore(p, -12) };
    case "previous":
      // "This month" is compared with the month before, not with the 2 days before it.
      if (p.preset === "week" || p.preset === "lastWeek")
        return { from: addDays(p.from, -7), to: addDays(p.to, -7) };
      if (p.preset === "month" || p.preset === "lastMonth")
        return { from: addMonths(p.from, -1), to: endBefore(p, -1) };
      if (p.preset === "quarter" || p.preset === "lastQuarter")
        return { from: addMonths(p.from, -3), to: endBefore(p, -3) };
      if (p.preset === "year") return { from: addMonths(p.from, -12), to: endBefore(p, -12) };
      return { from: addDays(p.from, -length), to: addDays(p.from, -1) };
  }
}
/** The end of a whole month stays the end of a month: 28 February is compared with 31 January. */
function endBefore(p: Period, months: number) {
  const next = addDays(p.to, 1);
  return next.endsWith("-01") ? addDays(addMonths(next, months), -1) : addMonths(p.to, months);
}

/** A period that is still running is compared with the same elapsed part of the one before. */
export function resolve(p: Period, now: number): Resolved {
  const whole = { from: dayStart(p.from), to: dayStart(addDays(p.to, 1)) };
  const running = whole.to > now;
  const span = { from: whole.from, to: Math.max(whole.from, Math.min(whole.to, now)) };
  const range = { from: p.from, to: p.to };
  const other = rangeBefore(p);
  if (!other) return { range, span, running, before: null };
  const from = dayStart(other.from);
  const end = dayStart(addDays(other.to, 1));
  const to = running ? Math.min(end, from + (span.to - span.from)) : end;
  return { range, span, running, before: { range: other, span: { from, to }, cut: to < end } };
}

const named = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(noon(date)).toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", {
    timeZone: "UTC",
    ...options,
  });
export const dateName = (date: string) =>
  named(date, { day: "numeric", month: "long", year: "numeric" });
export const shortDate = (date: string) => named(date, { day: "numeric", month: "long" });
export const monthName = (month: string) =>
  named(`${month}-01`, { month: "long", year: "numeric" });
export const rangeName = ({ from, to }: Range) =>
  from === to ? dateName(from) : `${dateName(from)} إلى ${dateName(to)}`;

export const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** Hour of the business day to the hour on the wall: 0 is 6. */
export const wallHour = (hour: number) => (hour + 6) % 24;
export function hourName(hour: number) {
  const wall = wallHour(hour);
  return `${wall % 12 || 12} ${wall < 12 ? "ص" : "م"}`;
}

/** How many of each weekday the period has, for an average per day. */
export function weekdayCounts(range: Range, now: number) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const last = range.to < businessDate(now) ? range.to : businessDate(now);
  for (let d = range.from; d <= last; d = addDays(d, 1)) counts[weekday(d)]!++;
  return counts;
}
