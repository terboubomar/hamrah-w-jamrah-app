// Charts of the reports. One colour for one series, bars from zero, and every figure also in a table.
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { SURFACE } from "@/components/panel";
import { useWide } from "@/hooks/use-panel";
import { top as toTop } from "@/hooks/use-place";
import { hourName, weekdays } from "@/lib/period";
import { show, type Unit } from "@/lib/reports";

/** Round steps the eye knows: 1, 2 or 5 and their tens. Minutes for a time. */
export function ticks(top: number, unit: Unit) {
  const base = unit === "money" ? 100 : unit === "seconds" ? 60 : unit === "rate" ? 0.01 : 1;
  const raw = Math.max(top / base, 1) / 3;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step =
    Math.max(
      [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= raw)!,
      1,
    ) * base;
  const count = Math.max(1, Math.ceil(top / step - 1e-9));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
const short = (value: number, unit: Unit) =>
  unit === "money"
    ? (value / 100).toLocaleString("en-US", {
        notation: value >= 1_000_000 ? "compact" : "standard",
      })
    : unit === "rate"
      ? `${Math.round(value * 100)}%`
      : unit === "seconds"
        ? `${Math.round(value / 60)} د`
        : value.toLocaleString("en-US");

/** One stop of the Tab key for the whole chart. The arrows move inside it. */
function useRoving(count: number, across = count) {
  const [picked, setPicked] = useState<number | null>(null);
  const current = picked === null || picked >= count ? null : picked;
  const stop = current ?? 0;
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const move = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: across,
      ArrowUp: -across,
      Home: -count,
      End: count,
    }[event.key];
    if (!move) return;
    event.preventDefault();
    const next = Math.min(count - 1, Math.max(0, stop + move));
    event.currentTarget.querySelector<HTMLElement>(`[data-i="${next}"]`)?.focus();
  };
  const mark = (i: number) => ({
    "data-i": i,
    tabIndex: i === stop ? 0 : -1,
    onFocus: () => setPicked(i),
    // A finger picks with its tap, so the first tap shows the figure and the second opens it.
    onPointerEnter: (event: { pointerType: string }) =>
      event.pointerType === "mouse" && setPicked(i),
  });
  return { picked: current, setPicked, onKeyDown, mark };
}

export type Bar = {
  key: string;
  /** Under the bar. */
  label: string;
  /** In words, for the line above the chart, the table and a screen reader. */
  name: string;
  /** Null: nothing to measure. Zero: measured, and zero. */
  value: number | null;
  before?: number | null | undefined;
  detail?: string;
  href: string;
};

export function BarChart({
  title,
  unit,
  bars,
  compared = false,
  valueName,
  children,
  headingLevel: Heading = "h2",
}: {
  title: string;
  unit: Unit;
  bars: Bar[];
  compared?: boolean;
  valueName: string;
  children?: ReactNode;
  headingLevel?: "h2" | "h3";
}) {
  const { picked, setPicked, onKeyDown, mark } = useRoving(bars.length);
  const values = bars.flatMap((b) => [b.value ?? 0, (compared && b.before) || 0]);
  const marks = ticks(Math.max(...values, 0), unit);
  const top = marks.at(-1)!;
  const shown = picked === null ? null : bars[picked]!;
  const best = bars.reduce<Bar | null>((a, b) => ((b.value ?? 0) > (a?.value ?? 0) ? b : a), null);
  const every = Math.ceil(bars.length / 7);
  const text = (b: Bar) =>
    `${b.name}: ${b.value === null ? "لا توجد بيانات" : show(unit, b.value)}${b.detail ? `، ${b.detail}` : ""}${
      compared && b.before !== undefined ? `، وفي المقارنة ${show(unit, b.before)}` : ""
    }`;
  return (
    <section className={`min-w-0 p-5 ${SURFACE}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Heading className="text-xl font-bold">{title}</Heading>
        {children}
      </div>
      <p className="mt-1 min-h-13 tabular-nums text-muted-foreground" aria-live="off">
        {shown ? text(shown) : best ? `الأعلى ${text(best)}` : "لا توجد بيانات في هذه الفترة."}
      </p>
      <div className="overflow-x-auto pt-3 [scrollbar-width:thin]">
        <div
          role="group"
          aria-label={`${title}. ${best ? `الأعلى ${text(best)}.` : "لا توجد بيانات."} تنقل بالأسهم.`}
          dir="ltr"
          className="flex"
          style={{ minWidth: bars.length > 31 ? `${bars.length * 12}px` : undefined }}
          onPointerLeave={() => setPicked(null)}
          onKeyDown={onKeyDown}
        >
          <div aria-hidden className="relative h-52 w-13 shrink-0 text-xs text-muted-foreground">
            {marks.map((m) => (
              <span
                key={m}
                className="absolute end-2 translate-y-1/2 whitespace-nowrap tabular-nums"
                style={{ bottom: `${(m / top) * 100}%` }}
              >
                {short(m, unit)}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative flex h-52">
              {marks.map((m) => (
                <div
                  key={m}
                  aria-hidden
                  className="absolute inset-x-0 border-t"
                  style={{ bottom: `${(m / top) * 100}%` }}
                />
              ))}
              {bars.map((b, i) => (
                <a
                  key={b.key}
                  href={b.href}
                  aria-label={text(b)}
                  onClick={(event) => {
                    if (picked !== i) {
                      event.preventDefault();
                      setPicked(i);
                    } else toTop();
                  }}
                  {...mark(i)}
                  className="relative flex h-full flex-1 items-end justify-center px-px outline-offset-0"
                >
                  <span
                    className={`w-full max-w-8 rounded-t-sm bg-chart-1 transition-opacity ${
                      picked === null || picked === i ? "" : "opacity-40"
                    }`}
                    style={{ height: `${((b.value ?? 0) / top) * 100}%` }}
                  />
                  {compared && typeof b.before === "number" && (
                    <span
                      className="absolute h-0.5 w-full max-w-10 bg-foreground"
                      style={{ bottom: `calc(${(b.before / top) * 100}% - 1px)` }}
                    />
                  )}
                </a>
              ))}
            </div>
            <div aria-hidden className="mt-1.5 flex h-5 text-xs text-muted-foreground">
              {bars.map((b, i) => (
                <span
                  key={b.key}
                  dir="rtl"
                  className="flex w-0 flex-1 justify-center whitespace-nowrap tabular-nums"
                >
                  {i % every === 0 && b.label}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
      {compared && (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-sm bg-chart-1" />
            الفترة المختارة
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-4 bg-foreground" />
            فترة المقارنة
          </li>
        </ul>
      )}
      <Numbers
        heads={["", valueName, ...(compared ? ["المقارنة"] : [])]}
        rows={bars.map((b) => [
          b.name,
          show(unit, b.value),
          ...(compared ? [b.before === undefined ? "—" : show(unit, b.before)] : []),
        ])}
      />
    </section>
  );
}

/** The same figures for whoever does not read a chart. */
export const Numbers = ({ heads, rows }: { heads: string[]; rows: string[][] }) => (
  <details className="mt-3">
    <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
      عرض الأرقام في جدول
    </summary>
    <div
      className="relative max-h-80 overflow-auto"
      tabIndex={0}
      role="region"
      aria-label="الأرقام"
    >
      <table className="w-full tabular-nums">
        <thead>
          <tr className="border-b text-sm text-muted-foreground">
            {heads.map((h, i) => (
              <th
                key={i}
                scope="col"
                className="sticky top-0 bg-card py-2 pe-3 text-start font-semibold"
              >
                {h || <span className="sr-only">الوقت</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((cell, i) => (
                <td key={i} className="py-2 pe-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </details>
);

/** Parts of a whole, longest first. */
export function Breakdown({
  title,
  rows,
  note,
}: {
  title: string;
  rows: { name: string; value: number; text: string; href?: string }[];
  note?: ReactNode;
}) {
  const all = rows.reduce((n, r) => n + r.value, 0);
  return (
    <section className={`min-w-0 p-5 ${SURFACE}`}>
      <h2 className="mb-3 text-xl font-bold">{title}</h2>
      <ul className="space-y-1">
        {rows.map((r) => {
          const share = all ? Math.round((r.value / all) * 100) : 0;
          const body = (
            <>
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="flex-1 font-semibold">{r.name}</span>
                <span className="tabular-nums text-muted-foreground">{r.text}</span>
                <span className="w-11 text-end font-bold tabular-nums">{share}%</span>
              </span>
              <span aria-hidden className="mt-1.5 block h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-foreground"
                  style={{ width: `${share}%` }}
                />
              </span>
            </>
          );
          return (
            <li key={r.name}>
              {r.href ? (
                <a
                  href={r.href}
                  onClick={toTop}
                  className="-mx-2 block min-h-11 rounded-lg px-2 py-2 hover:bg-accent"
                >
                  {body}
                </a>
              ) : (
                <div className="py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {note && <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

export type HeatCell = { value: number | null; text: string; href: string };

/** Days by hours. Hours go down on a narrow screen, so nothing has to be scrolled sideways. */
export function Heatmap({
  title,
  unit,
  cellOf,
  idle,
}: {
  title: string;
  unit: Unit;
  cellOf: (day: number, hour: number) => HeatCell;
  /** What stands above while nothing is picked. */
  idle: string;
}) {
  const [box, wide] = useWide(700);
  const days = weekdays.map((_, i) => i);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const [rows, columns] = wide ? [days, hours] : [hours, days];
  const cells = rows.flatMap((r) =>
    columns.map((c) => {
      const [day, hour] = wide ? [r, c] : [c, r];
      return { day, hour, ...cellOf(day, hour) };
    }),
  );
  const { picked, setPicked, onKeyDown, mark } = useRoving(cells.length, columns.length);
  const top = Math.max(...cells.map((c) => c.value ?? 0), 0);
  // Five steps of one colour. Zero and "no data" are not on the scale.
  const level = (value: number | null) =>
    !value || !top ? 0 : Math.min(5, Math.ceil((value / top) * 5 - 1e-9));
  const fill = (n: number) =>
    `color-mix(in oklab, var(--chart-1) ${[0, 16, 36, 58, 80, 100][n]}%, var(--card))`;
  const name = (c: { day: number; hour: number }) => `${weekdays[c.day]} ${hourName(c.hour)}`;
  const shown = picked === null ? null : cells[picked]!;
  const head = "text-xs font-semibold text-muted-foreground tabular-nums";
  return (
    <div ref={box}>
      <p className="min-h-13 tabular-nums text-muted-foreground @2xl:min-h-7">
        {shown ? `${name(shown)}: ${shown.text}` : idle}
      </p>
      <div
        role="grid"
        aria-label={`${title}. تنقل بالأسهم.`}
        className="mt-2 grid gap-0.5"
        style={{ gridTemplateColumns: `auto repeat(${columns.length}, minmax(0, 1fr))` }}
        onKeyDown={(event) => {
          // The grid runs from right to left.
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            const next = Math.min(
              cells.length - 1,
              Math.max(0, (picked ?? 0) + (event.key === "ArrowLeft" ? 1 : -1)),
            );
            event.currentTarget.querySelector<HTMLElement>(`[data-i="${next}"]`)?.focus();
          } else onKeyDown(event);
        }}
        onPointerLeave={() => setPicked(null)}
      >
        <div role="row" className="contents">
          <span role="columnheader">
            <span className="sr-only">{wide ? "اليوم" : "الساعة"}</span>
          </span>
          {columns.map((c) => (
            <span
              key={c}
              role="columnheader"
              className={`${head} relative truncate pb-1 text-center`}
            >
              <span className="sr-only">{wide ? hourName(c) : weekdays[c]}</span>
              <span aria-hidden>
                {wide ? c % 3 === 0 && hourName(c) : weekdays[c]!.replace("ال", "").slice(0, 5)}
              </span>
            </span>
          ))}
        </div>
        {rows.map((r, i) => (
          <div key={r} role="row" className="contents">
            <span role="rowheader" className={`${head} flex items-center whitespace-nowrap pe-2`}>
              {wide ? weekdays[r] : hourName(r)}
            </span>
            {columns.map((c, j) => {
              const at = i * columns.length + j;
              const cell = cells[at]!;
              const n = level(cell.value);
              return (
                <span key={c} role="gridcell" className="contents">
                  <a
                    href={cell.href}
                    aria-label={`${name(cell)}: ${cell.text}`}
                    {...mark(at)}
                    onClick={(event) => {
                      if (picked !== at) {
                        event.preventDefault();
                        setPicked(at);
                      } else toTop();
                    }}
                    className={`relative grid h-8 place-items-center rounded-sm outline-offset-1 @2xl:h-11 ${
                      n ? "" : cell.value === 0 ? "bg-muted" : "border border-dashed"
                    } ${picked === at ? "z-10 ring-2 ring-foreground" : ""}`}
                    style={n ? { backgroundColor: fill(n) } : undefined}
                  />
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          أقل
          <span aria-hidden className="flex gap-0.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className="h-3 w-6 rounded-sm" style={{ backgroundColor: fill(n) }} />
            ))}
          </span>
          أعلى{top > 0 && ` (${show(unit, top)})`}
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-3 w-6 rounded-sm bg-muted" />
          صفر
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-3 w-6 rounded-sm border border-dashed" />
          لا توجد بيانات كافية
        </span>
      </div>
      <Numbers
        heads={["الساعة", ...weekdays]}
        rows={hours.map((h) => [
          hourName(h),
          ...days.map((d) => {
            const { value } = cellOf(d, h);
            return show(unit, value);
          }),
        ])}
      />
    </div>
  );
}
