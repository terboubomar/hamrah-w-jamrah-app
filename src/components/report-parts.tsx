// What all reports and payment pages share: the frame, one figure, a page of records and the exports.
import {
  keepPreviousData,
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ChevronDown,
  CircleAlert,
  Download,
  FlaskConical,
  Info,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import logo from "@/assets/logo.svg";
import { SURFACE } from "@/components/panel";
import { PeriodPicker } from "@/components/period-picker";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { saveFailed } from "@/hooks/use-panel";
import { top, type Place } from "@/hooks/use-place";
import { riyadh } from "@/lib/admin";
import { resolve, type Period } from "@/lib/period";
import type { ReportKey } from "@/lib/report-list";
import {
  change,
  metrics,
  periodNotes,
  show,
  type Change,
  type List,
  type ListFilter,
  type MetricKey,
  type Summary,
} from "@/lib/reports";
import { exportReportFn } from "@/lib/reports.functions";
import { bookCsv, cellText, saveFile, toXlsx, type Workbook } from "@/lib/workbook";

export const moment = (iso: string) =>
  riyadh(iso, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** A report's data. While another period loads, the old figures stay and the frame says they are old. */
export function useReport<T>(key: readonly unknown[], load: () => Promise<T>) {
  return useQuery({
    queryKey: ["report", ...key],
    queryFn: load,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

// Exports.

export type ExportRequest = {
  report: ReportKey;
  period: Period;
  filter?: ListFilter;
  list?: List;
};
const PAPER_ROWS = 1500;

export function useExport() {
  const load = useServerFn(exportReportFn);
  const client = useQueryClient();
  const [paper, setPaper] = useState<Workbook | null>(null);
  const run = useMutation({
    mutationFn: async ({
      format,
      ...rest
    }: ExportRequest & { format: "xlsx" | "csv" | "print" }) => {
      const book = await load({ data: { filter: {}, ...rest, format } });
      if (format === "xlsx") saveFile(`${book.file}.xlsx`, await toXlsx(book));
      else if (format === "csv")
        saveFile(`${book.file}.csv`, new Blob([bookCsv(book)], { type: "text/csv;charset=utf-8" }));
      else setPaper(book);
    },
    onError: () => saveFailed("لم يكتمل التصدير. حاول مرة أخرى."),
    onSettled: () => client.invalidateQueries({ queryKey: ["report", "exported"] }),
  });
  return { run, paper: paper && <Paper book={paper} done={() => setPaper(null)} /> };
}

export function ExportMenu({
  request,
  label = "تصدير",
  name,
}: {
  request: ExportRequest;
  label?: string;
  /** For a screen reader, where several stand in one list. */
  name?: string;
}) {
  const { run, paper } = useExport();
  return (
    <>
      <DropdownMenu dir="rtl">
        <DropdownMenuTrigger asChild>
          <Button variant="outline" loading={run.isPending} aria-label={name}>
            <Download aria-hidden />
            {label}
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(
            [
              ["xlsx", "ملف Excel ‏(XLSX)"],
              ["csv", "ملف CSV"],
              ["print", "طباعة أو حفظ PDF"],
            ] as const
          ).map(([format, text]) => (
            <DropdownMenuItem
              key={format}
              className="min-h-11 text-base"
              onSelect={() => run.mutate({ ...request, format })}
            >
              {text}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {paper}
    </>
  );
}

/** The report on paper, or as a PDF from the browser's own print window. */
function Paper({ book, done }: { book: Workbook; done: () => void }) {
  useEffect(() => {
    const before = document.title;
    // The PDF gets this name.
    document.title = book.file;
    // One moment for the logo.
    const timer = setTimeout(() => window.print(), 300);
    const after = () => {
      document.title = before;
      done();
    };
    window.addEventListener("afterprint", after);
    return () => {
      clearTimeout(timer);
      document.title = before;
      window.removeEventListener("afterprint", after);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book]);
  const line = "border-b border-neutral-300 px-1.5 py-1 text-start align-top";
  return createPortal(
    <div data-report dir="rtl" aria-hidden="true" className="hidden print:block">
      <div className="mb-4 flex items-start gap-4 border-b-2 border-black pb-3">
        <img src={logo} alt="" className="w-16" />
        <div className="flex-1">
          <h1 className="text-xl font-bold">{book.title}</h1>
          <dl className="mt-1 grid grid-cols-2 gap-x-6">
            {book.facts.map(([name, value]) => (
              <div key={name} className="flex gap-1.5">
                <dt className="font-semibold">{name}:</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {book.sheets.map((sheet) => (
        <section key={sheet.name} className="mb-6">
          <h2 className="mb-1 break-after-avoid text-base font-bold">{sheet.name}</h2>
          {sheet.note && <p className="break-after-avoid">{sheet.note}</p>}
          {sheet.rows.length > PAPER_ROWS && (
            <p className="font-bold">
              أول {PAPER_ROWS} سطر من {sheet.rows.length}. ملف Excel فيه كل السطور.
            </p>
          )}
          <table className="w-full border-collapse tabular-nums">
            <thead className="table-header-group">
              <tr>
                {sheet.columns.map((c) => (
                  <th key={c.name} className="border-b-2 border-black px-1.5 py-1 text-start">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.length === 0 && (
                <tr>
                  <td colSpan={sheet.columns.length} className={line}>
                    لا توجد سجلات في هذه الفترة.
                  </td>
                </tr>
              )}
              {sheet.rows.slice(0, PAPER_ROWS).map((row, i) => (
                <tr key={i} className="break-inside-avoid">
                  {row.map((cell, j) => (
                    <td key={j} className={`${line} whitespace-pre-line wrap-anywhere`}>
                      <bdi>{cellText(cell, sheet.columns[j]?.type)}</bdi>
                    </td>
                  ))}
                </tr>
              ))}
              {sheet.total && (
                <tr className="break-inside-avoid border-t-2 border-black font-bold">
                  {sheet.total.map((cell, j) => (
                    <td key={j} className="px-1.5 py-1">
                      {cellText(cell, sheet.columns[j]?.type)}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </section>
      ))}
    </div>,
    document.body,
  );
}

// The frame.

export const TestMode = () => (
  <p className="flex items-center gap-3 rounded-xl bg-info-subtle p-4 font-semibold text-info">
    <FlaskConical aria-hidden className="size-5 shrink-0" />
    وضع الدفع التجريبي — هذه الأرقام لا تمثل مبيعات فعلية
  </p>
);

type Answer = { asOf: string; test: boolean };

/** The period, how fresh the figures are, and what one can do with them. Then the figures. */
export function Frame({
  place,
  answer,
  error,
  since = null,
  compared = true,
  dated = true,
  exported,
  old = false,
  children,
}: {
  place: Place;
  answer: Answer | undefined;
  error: unknown;
  since?: string | null;
  compared?: boolean;
  /** Off for pages that show now, whatever the period. */
  dated?: boolean;
  exported?: ExportRequest;
  /** The figures below are still those of the period before. */
  old?: boolean;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const busy = useIsFetching({ queryKey: ["report"] }) > 0;
  const notes = dated
    ? periodNotes(
        resolve(compared ? place.period : { ...place.period, compare: "none" }, place.now),
        compared ? since : null,
      )
    : [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {dated && (
          <PeriodPicker
            period={place.period}
            setPeriod={place.setPeriod}
            now={place.now}
            compared={compared}
          />
        )}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <p role="status" className="text-sm tabular-nums text-muted-foreground">
            {busy
              ? "جارٍ التحديث"
              : answer &&
                `آخر تحديث ${riyadh(answer.asOf, { hour: "numeric", minute: "2-digit" })}`}
          </p>
          <Button
            variant="ghost"
            size="icon"
            aria-label="تحديث الأرقام"
            title="تحديث الأرقام"
            disabled={busy}
            onClick={() => void client.invalidateQueries({ queryKey: ["report"] })}
          >
            <RefreshCw aria-hidden className={`!size-5 ${busy ? "animate-spin" : ""}`} />
          </Button>
          {exported && <ExportMenu request={exported} />}
        </div>
      </div>
      {answer?.test && <TestMode />}
      {error && answer ? (
        <p
          role="alert"
          className="flex items-center gap-3 rounded-xl bg-warning-subtle p-4 font-semibold text-warning"
        >
          <CircleAlert aria-hidden className="size-5 shrink-0" />
          تعذّر التحديث. الأرقام من {moment(answer.asOf)}.
        </p>
      ) : null}
      {notes.length > 0 && (
        <ul className="space-y-0.5 text-sm text-muted-foreground">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <div
        aria-busy={old}
        className={`space-y-5 transition-opacity ${old ? "pointer-events-none opacity-50" : ""}`}
      >
        {children}
      </div>
    </div>
  );
}

/** The pages inside one page of the side menu. */
export function Tabs({
  label,
  place,
  page,
  tabs,
}: {
  label: string;
  place: Place;
  page: string;
  tabs: { value: string; name: string; count?: number }[];
}) {
  return (
    <nav aria-label={label} className="-mx-page border-b px-page print:hidden">
      <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
        {tabs.map(({ value, name }) => {
          const on = place.tab === value;
          return (
            <li key={value} className="shrink-0">
              <a
                // On a phone the open one may be out of sight.
                ref={on ? (a) => a?.scrollIntoView?.({ block: "nearest", inline: "center" }) : null}
                href={place.link(value ? `${page}/${value}` : page)}
                onClick={top}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 font-semibold outline-offset-[-2px] ${
                  on
                    ? "border-brand text-brand"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {name}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// Figures.

/** The definition of a figure. A press works with a finger, a mouse and a keyboard alike. */
export const Definition = ({ name, text }: { name: string; text: string }) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label={`تعريف ${name}`}
        className="relative z-10 -my-3 -me-3 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <Info aria-hidden className="size-4" />
      </button>
    </PopoverTrigger>
    <PopoverContent dir="rtl" className="w-80 max-w-[90vw]">
      <p className="font-bold">{name}</p>
      <p className="mt-1">{text}</p>
    </PopoverContent>
  </Popover>
);

export function ChangeText({ change: c }: { change: Change }) {
  const Icon = (c.difference ?? 0) < 0 ? TrendingDown : TrendingUp;
  const moved = c.tone === "good" || c.tone === "bad";
  return (
    <span
      className={`flex items-center gap-1.5 text-sm tabular-nums ${
        c.tone === "good"
          ? "text-money-up"
          : c.tone === "bad"
            ? "text-money-down"
            : "text-muted-foreground"
      }`}
    >
      {moved && <Icon aria-hidden className="size-4 shrink-0" />}
      <span>
        <bdi>{c.text}</bdi>
        {moved && <span className="sr-only">، {c.tone === "good" ? "تحسن" : "تراجع"}</span>}
      </span>
    </span>
  );
}

export function Kpi({
  metric,
  now,
  before,
  href,
  icon: Icon,
}: {
  metric: MetricKey;
  now: Summary;
  before: Summary | null;
  href: string;
  icon?: LucideIcon;
}) {
  const m = metrics[metric];
  const value = m.value(now);
  const old = before && m.value(before);
  return (
    <li
      className={`relative flex flex-wrap items-center gap-x-3 px-5 py-4 transition-colors hover:bg-muted/50 @xl:flex-col @xl:flex-nowrap @xl:items-start ${SURFACE}`}
    >
      <span className="flex flex-1 items-center gap-2 text-muted-foreground @xl:w-full @xl:flex-none">
        {Icon && <Icon aria-hidden className="size-5 shrink-0" />}
        <span className="@xl:flex-1">{m.name}</span>
        <Definition name={m.name} text={m.text} />
      </span>
      <a
        href={href}
        onClick={top}
        // The link covers the whole card.
        className="whitespace-nowrap text-2xl font-bold tabular-nums after:absolute after:inset-0 after:rounded-xl @5xl:text-figure"
      >
        <span className="sr-only">{m.name}: </span>
        {m.unit === "money" && value !== null ? (
          <>
            {show("money", value).replace(" ر.س", "")}
            <span className="ms-1.5 text-base font-semibold">ر.س</span>
          </>
        ) : (
          show(m.unit, value)
        )}
      </a>
      {before && (
        <span className="w-full">
          <ChangeText change={change(value, old, m.unit, m.better)} />
          <span className="block text-sm tabular-nums text-muted-foreground">
            في المقارنة: {show(m.unit, old)}
          </span>
        </span>
      )}
    </li>
  );
}

export const KpiRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <ul aria-label={label} className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
    {children}
  </ul>
);

/** A smaller figure without a definition of its own. */
export const Fact = ({
  name,
  value,
  detail,
}: {
  name: string;
  value: ReactNode;
  detail?: ReactNode;
}) => (
  <div className="py-3">
    <dt className="text-sm text-muted-foreground">{name}</dt>
    <dd className="text-xl font-bold tabular-nums">{value}</dd>
    {detail && <dd className="text-sm tabular-nums text-muted-foreground">{detail}</dd>}
  </div>
);

export function Pager({
  page,
  pages,
  go,
}: {
  page: number;
  pages: number;
  go: (page: number) => void;
}) {
  if (pages <= 1) return null;
  const to = (next: number) => () => {
    go(next);
    top();
  };
  return (
    <nav aria-label="الصفحات" className="mt-3 flex items-center justify-center gap-4">
      <Button variant="outline" disabled={page === 0} onClick={to(page - 1)}>
        السابق
      </Button>
      <span className="tabular-nums">
        {page + 1} من {pages}
      </span>
      <Button variant="outline" disabled={page + 1 >= pages} onClick={to(page + 1)}>
        التالي
      </Button>
    </nav>
  );
}
