import { payName, riyadh, stateName } from "./admin";
import { rangeName, resolve, weekdays, hourName, monthName, type Period } from "./period";
import {
  average,
  caseNames,
  change,
  financeDefinitions,
  financeFigures,
  heatValue,
  LIMITATIONS,
  listNames,
  matchNames,
  matchReasons,
  metrics,
  netSales,
  ratio,
  targetNames,
  targetPeriodNames,
  targetUnit,
  targetValue,
  type Found,
  type List,
  type ListFilter,
  type MetricKey,
  type StageKey,
  type Unit,
} from "./reports";
import * as reports from "./reports.server";
import type { ReportKey } from "./report-list";
import { reportList } from "./report-list";
import type { CellType, Sheet, Typed, Value, Workbook } from "./workbook";

// Builds every export from the same answers the pages show.

const kindName = { pickup: "استلام من الفرع", car: "استلام من السيارة", delivery: "توصيل" };
const refundName = { pending: "معلق", completed: "مكتمل", failed: "متعثر" };
const typeOf: Record<Unit, CellType> = {
  money: "money",
  count: "count",
  rate: "rate",
  seconds: "seconds",
};
const cell = (value: Value, type: CellType): Typed => ({ value, type });

const pick = (keys: MetricKey[]) => keys.map((key) => ({ key, ...metrics[key] }));

async function summarySheet(period: Period, now: number): Promise<Sheet> {
  const { summary, money } = await reports.finance(period, now);
  const keys = Object.keys(metrics) as MetricKey[];
  const { span, running } = resolve(period, now);
  return {
    name: "الملخص التنفيذي",
    columns: [
      { name: "المؤشر", width: 28 },
      { name: "القيمة" },
      { name: "فترة المقارنة" },
      { name: "الفرق" },
      { name: "نسبة التغير", type: "rate" },
      { name: "ملاحظة", width: 34 },
    ],
    rows: [
      ...pick(keys).map((m) => {
        const value = m.value(summary.now);
        const old = summary.before && m.value(summary.before);
        const c = change(value, old, m.unit, m.better);
        return [
          m.name,
          cell(value, typeOf[m.unit]),
          cell(old, typeOf[m.unit]),
          cell(c.difference, typeOf[m.unit]),
          c.percent === null ? null : c.percent / 100,
          summary.before ? (m.unit === "rate" ? c.text : "") : "بدون مقارنة",
        ];
      }),
      ...financeFigures(summary.now, money.now, span, running).map((f) => [
        financeDefinitions[f.key][0],
        cell(f.value ?? "البيانات غير متوفرة", "money"),
        null,
        null,
        null,
        f.reason ??
          (f.upTo
            ? `حتى ${riyadh(f.upTo, { dateStyle: "short", timeStyle: "short" })}`
            : f.estimate
              ? "تقدير"
              : ""),
      ]),
    ],
  };
}

async function salesSheet(period: Period, now: number): Promise<Sheet> {
  const { series, summary } = await reports.sales(period, "day", undefined, now);
  const s = summary.now;
  return {
    name: "المبيعات",
    columns: [
      { name: "يوم العمل", type: "date" },
      { name: "اليوم", width: 12 },
      { name: "إجمالي المبيعات", type: "money" },
      { name: "أُلغيت بعد الدفع", type: "money" },
      { name: "صافي المبيعات", type: "money" },
      { name: "الطلبات المحتسبة", type: "count", width: 16 },
      { name: "متوسط الطلب", type: "money" },
    ],
    rows: series.now.map((p) => [
      p.at.slice(0, 10),
      weekdays[new Date(`${p.at.slice(0, 10)}T00:00:00Z`).getUTCDay()]!,
      p.gross,
      p.reversed,
      p.gross - p.reversed,
      p.orders,
      average(p.orders_total, p.orders),
    ]),
    total: [
      "المجموع",
      null,
      s.gross,
      s.reversed,
      netSales(s),
      s.orders,
      average(s.orders_total, s.orders),
    ],
  };
}

const orderCells = (o: Found): Sheet["rows"][number] => [
  String(o.order_no),
  o.at,
  stateName(o),
  payName(o),
  kindName[o.kind],
  o.customer_name,
  o.customer_phone,
  o.subtotal,
  o.delivery_fee,
  o.total,
  o.reject_reason,
];
async function ordersSheet(
  period: Period,
  now: number,
  list: List,
  filter: ListFilter = {},
): Promise<Sheet> {
  const all = await reports.everyRecord(period, list, filter, now);
  return {
    name: list === "arrived" ? "الطلبات" : listNames[list],
    ...(all.cut && { note: `أول ${all.rows.length} من ${all.total} طلب. اختر فترة أقصر للباقي` }),
    columns: [
      { name: "رقم الطلب", width: 12 },
      { name: "الوقت", type: "time" },
      { name: "الحالة" },
      { name: "الدفع", width: 16 },
      { name: "النوع", width: 20 },
      { name: "العميل" },
      { name: "الجوال", width: 14 },
      { name: "المنتجات", type: "money" },
      { name: "التوصيل", type: "money", width: 12 },
      { name: "المبلغ", type: "money" },
      { name: "سبب الرفض" },
    ],
    rows: all.rows.map(orderCells),
    total: [
      "المجموع",
      null,
      null,
      null,
      null,
      null,
      null,
      all.products,
      all.delivery,
      all.sum,
      null,
    ],
  };
}

async function paymentsSheet(period: Period, now: number, filter: ListFilter = {}): Promise<Sheet> {
  const all = await reports.everyRecord(period, "gross", filter, now);
  const net = (o: Found) => (o.fee === null ? null : o.total - (o.refunded ?? 0) - o.fee);
  return {
    name: "المدفوعات",
    note: "الرسوم والصافي فارغة حيث لم تُقرأ بيانات ميسر",
    columns: [
      { name: "المرجع", width: 38 },
      { name: "رقم الطلب", width: 12 },
      { name: "وقت الدفع", type: "time" },
      { name: "الطريقة", width: 18 },
      { name: "المبلغ", type: "money" },
      { name: "المسترد", type: "money" },
      { name: "الرسوم", type: "money", width: 12 },
      { name: "الصافي", type: "money" },
      { name: "حالة الرسوم", width: 14 },
      { name: "التسوية", width: 38 },
      { name: "المطابقة" },
    ],
    rows: all.rows.map((o) => [
      o.method === "pickup" ? null : o.payment_id,
      String(o.order_no),
      o.at,
      o.method === "pickup" ? "عند الاستلام" : "إلكتروني",
      o.total,
      o.refund_state === "completed" ? o.total : 0,
      o.fee,
      o.method === "pickup" ? o.total : net(o),
      o.method === "pickup"
        ? "بلا رسوم"
        : o.fee === null
          ? "غير متوفرة"
          : o.fee_final
            ? "نهائية"
            : "تقديرية",
      o.settlement_id,
      o.method === "pickup"
        ? "لا تنطبق"
        : o.difference
          ? matchNames[o.difference]
          : o.known
            ? "مطابق"
            : matchNames.INSUFFICIENT_DATA,
    ]),
    total: ["المجموع", null, null, null, all.sum, null, null, null, null, null, null],
  };
}

async function refundsSheet(period: Period, now: number, filter: ListFilter = {}): Promise<Sheet> {
  const all = await reports.everyRecord(period, "refunds", filter, now);
  return {
    name: "الاستردادات",
    columns: [
      { name: "رقم الطلب", width: 12 },
      { name: "وقت الرفض", type: "time" },
      { name: "المبلغ", type: "money" },
      { name: "الحالة", width: 12 },
      { name: "وقت الاكتمال", type: "time" },
      { name: "السبب" },
      { name: "مرجع الدفع", width: 38 },
      { name: "المحاولات", type: "count" },
      { name: "الموظف" },
    ],
    rows: all.rows.map((o) => [
      String(o.order_no),
      o.at,
      o.total,
      refundName[o.refund_state!],
      o.refunded_at,
      o.reject_reason,
      o.payment_id,
      o.attempts || null,
      o.refund_by,
    ]),
    total: ["المجموع", null, all.sum, null, null, null, null, null, null],
  };
}

async function matchSheet(period: Period, now: number): Promise<Sheet> {
  const found = await reports.everyMatch(period, now);
  return {
    name: "المطابقة",
    ...(found.total > found.rows.length && {
      note: `أول ${found.rows.length} من ${found.total}. اختر فترة أقصر للباقي`,
    }),
    columns: [
      { name: "النتيجة" },
      { name: "رقم الطلب", width: 12 },
      { name: "المرجع", width: 38 },
      { name: "الوقت", type: "time" },
      { name: "المتوقع", type: "money" },
      { name: "الفعلي", type: "money" },
      { name: "الفرق", type: "money", flag: true },
      { name: "السبب", width: 44 },
    ],
    rows: found.rows.map((m) => [
      matchNames[m.kind],
      m.order_no && String(m.order_no),
      m.reference,
      m.at,
      m.expected,
      m.actual,
      m.expected === null || m.actual === null ? null : m.actual - m.expected,
      matchReasons[m.kind],
    ]),
  };
}

async function casesSheet(): Promise<Sheet> {
  const { rows } = await reports.everyCase();
  return {
    name: "الفروقات",
    note: "كل الفترات",
    columns: [
      { name: "الحالة", width: 18 },
      { name: "النوع" },
      { name: "رقم الطلب", width: 12 },
      { name: "المرجع", width: 38 },
      { name: "المتوقع", type: "money" },
      { name: "الفعلي", type: "money" },
      { name: "الفرق", type: "money", flag: true },
      { name: "اكتُشف", type: "time" },
      { name: "سجل المراجعة", width: 60 },
    ],
    rows: rows.map((c) => [
      caseNames[c.status],
      matchNames[c.kind],
      c.order_no && String(c.order_no),
      c.reference,
      c.expected,
      c.actual,
      c.expected === null || c.actual === null ? null : c.actual - c.expected,
      c.detected_at,
      c.events
        .map(
          (e) =>
            `${riyadh(e.created_at, { dateStyle: "short", timeStyle: "short" })} ${e.actor}: ${caseNames[e.status]}${e.note ? `، ${e.note}` : ""}`,
        )
        .join("\n"),
    ]),
  };
}

async function productsSheets(period: Period, now: number): Promise<Sheet[]> {
  const r = await reports.products(period, now);
  const old = new Map(r.before?.products.map((p) => [p.item, p.total]));
  const all = r.now.products.reduce((n, p) => n + p.total, 0);
  return [
    {
      name: "المنتجات",
      note: "تشمل الأسعار الإضافات، ولا تشمل التوصيل",
      columns: [
        { name: "المنتج", width: 30 },
        { name: "التصنيف" },
        { name: "الكمية", type: "count" },
        { name: "الطلبات", type: "count" },
        { name: "المبيعات", type: "money" },
        { name: "نسبة المساهمة", type: "rate", width: 16 },
        { name: "النمو", type: "rate" },
        { name: "متوسط السعر", type: "money" },
      ],
      rows: r.now.products.map((p) => [
        p.name,
        p.category ?? "لم يعد في القائمة",
        p.quantity,
        p.orders,
        p.total,
        ratio(p.total, all),
        old.get(p.item) ? p.total / old.get(p.item)! - 1 : null,
        average(p.total, p.quantity),
      ]),
      total: [
        "المجموع",
        null,
        r.now.products.reduce((n, p) => n + p.quantity, 0),
        r.now.orders,
        all,
        all ? 1 : null,
        null,
        null,
      ],
    },
    {
      name: "الإضافات",
      columns: [
        { name: "الإضافة أو الاختيار", width: 32 },
        { name: "الكمية", type: "count" },
        { name: "الطلبات", type: "count" },
        { name: "من الطلبات", type: "rate" },
      ],
      rows: r.now.choices.map((c) => [c.name, c.quantity, c.orders, ratio(c.orders, r.now.orders)]),
    },
  ];
}

async function hoursSheet(period: Period, now: number): Promise<Sheet> {
  const { cells } = await reports.hours(period, now);
  return {
    name: "ساعات الذروة",
    columns: [
      { name: "اليوم", width: 12 },
      { name: "من", width: 10 },
      { name: "الطلبات", type: "count" },
      { name: "المبيعات", type: "money" },
      { name: "متوسط الطلب", type: "money" },
      { name: "متوسط التحضير", type: "seconds" },
      { name: "نسبة الرفض", type: "rate" },
    ],
    rows: cells.map((c) => [
      weekdays[c.day]!,
      hourName(c.hour),
      c.orders,
      c.total,
      heatValue(c, "average"),
      heatValue(c, "prepare"),
      heatValue(c, "rejection"),
    ]),
  };
}

const stageNames: Record<StageKey, string> = {
  accept: "من الوصول إلى القبول",
  prepare: "من القبول إلى الجاهزية",
  collect: "من الجاهزية إلى استلام العميل",
  handover: "من الجاهزية إلى تسليم المندوب",
  life: "من الوصول إلى الاكتمال",
};
async function timesSheet(period: Period, now: number): Promise<Sheet> {
  const { report } = await reports.operations(period, now);
  return {
    name: "أوقات التشغيل",
    columns: [
      { name: "المرحلة", width: 34 },
      { name: "طلبات محسوبة", type: "count", width: 16 },
      { name: "مستبعدة", type: "count" },
      { name: "المتوسط", type: "seconds" },
      { name: "الوسيط", type: "seconds" },
      { name: "90% أسرع من", type: "seconds" },
      { name: "تجاوزت الهدف", type: "count", width: 16 },
    ],
    rows: (Object.keys(stageNames) as StageKey[]).map((key) => {
      const s = report.now.stages[key];
      return [
        stageNames[key],
        s?.orders ?? 0,
        s?.invalid ?? 0,
        s?.average ?? null,
        s?.median ?? null,
        s?.p90 ?? null,
        key === "life" ? null : (s?.over ?? 0),
      ];
    }),
  };
}

async function rejectionSheets(period: Period, now: number): Promise<Sheet[]> {
  const { rejections } = await reports.operations(period, now);
  const sum = (key: "orders" | "total" | "paid" | "refunded" | "owed") =>
    rejections.reduce((n, r) => n + r[key], 0);
  return [
    {
      name: "أسباب الرفض والإلغاء",
      note: "قيمة الطلبات قيمة محتملة، لا خسارة مؤكدة",
      columns: [
        { name: "السبب", width: 30 },
        { name: "الطلبات", type: "count" },
        { name: "قيمة الطلبات", type: "money" },
        { name: "المدفوع منها", type: "money" },
        { name: "أُعيد", type: "money" },
        { name: "لم يُعَد بعد", type: "money", flag: true },
      ],
      rows: rejections.map((r) => [r.reason, r.orders, r.total, r.paid, r.refunded, r.owed]),
      total: ["المجموع", sum("orders"), sum("total"), sum("paid"), sum("refunded"), sum("owed")],
    },
    await ordersSheet(period, now, "lost"),
  ];
}

async function customersSheets(period: Period, now: number): Promise<Sheet[]> {
  const { now: c } = await reports.customers(period, now);
  const line = (name: string, value: Value, type: CellType) => [name, cell(value, type)];
  return [
    {
      name: "العملاء",
      note: "العميل هو رقم جواله، والجديد من لم يشترِ قبل الفترة في كل السجل",
      columns: [{ name: "المؤشر", width: 44 }, { name: "القيمة" }],
      rows: [
        line("عملاء اشتروا في الفترة", c.customers, "count"),
        line("جدد", c.new, "count"),
        line("عائدون", c.returning, "count"),
        line("نسبة من اشتروا مرتين فأكثر", ratio(c.repeat, c.customers), "rate"),
        line("متوسط إنفاق العميل في الفترة", average(c.total, c.customers), "money"),
        line("متوسط الأيام بين طلبين", c.gap_days, "count"),
        line("جدد طلبوا مرة ثانية حتى الآن", ratio(c.second, c.new), "rate"),
        line("لم يطلبوا منذ 30 يومًا", c.quiet[0], "count"),
        line("لم يطلبوا منذ 60 يومًا", c.quiet[1], "count"),
        line("لم يطلبوا منذ 90 يومًا", c.quiet[2], "count"),
      ],
    },
    {
      name: "عودة العملاء بالأشهر",
      note: "نسبة من طلبوا في كل شهر بعد شهر أول طلب",
      columns: [
        { name: "شهر أول طلب", width: 18 },
        { name: "العملاء", type: "count" },
        ...[1, 2, 3, 4, 5].map((n) => ({ name: `بعد ${n}`, type: "rate" as const })),
      ],
      rows: c.cohorts.map(({ month, kept }) => [
        monthName(month),
        kept["0"] ?? 0,
        ...[1, 2, 3, 4, 5].map((n) =>
          kept[n] === undefined ? null : ratio(kept[n], kept["0"] ?? 0),
        ),
      ]),
    },
    {
      name: "أعلى العملاء شراءً",
      columns: [
        { name: "العميل" },
        { name: "الجوال", width: 14 },
        { name: "طلبات الفترة", type: "count", width: 14 },
        { name: "مشتريات الفترة", type: "money" },
        { name: "كل الطلبات", type: "count" },
        { name: "كل المشتريات", type: "money" },
        { name: "آخر طلب", type: "time" },
      ],
      rows: c.top.map((t) => [
        t.name,
        t.phone,
        t.orders,
        t.total,
        t.lifetime_orders,
        t.lifetime,
        t.last,
      ]),
    },
  ];
}

async function settlementsSheet(period: Period, now: number): Promise<Sheet> {
  const { rows } = await reports.settlements(period, now);
  return {
    name: "التسويات",
    note: "كما يعرضها ميسر. لا تؤكد وصول المبلغ إلى البنك",
    columns: [
      { name: "رقم التسوية", width: 38 },
      { name: "التاريخ", type: "time" },
      { name: "المبلغ", type: "money" },
      { name: "رسوم التحويل", type: "money" },
      { name: "المحوّل", type: "money" },
      { name: "العمليات", type: "count" },
      { name: "مجموع العمليات", type: "money" },
      { name: "الفرق", type: "money", flag: true },
    ],
    rows: rows.map((s) => [
      s.id,
      s.created_at,
      s.amount,
      s.fee,
      s.amount - s.fee,
      s.found,
      s.total,
      s.total - s.amount,
    ]),
  };
}

async function closingSheet(period: Period): Promise<Sheet> {
  const rows = (await reports.everyClosing()).filter(
    (c) => c.business_date >= period.from && c.business_date <= period.to,
  );
  return {
    name: "الإغلاق اليومي",
    note: "كل سطر إغلاق أو إعادة فتح، والأرقام كما كانت وقتها",
    columns: [
      { name: "يوم العمل", type: "date" },
      { name: "الإجراء", width: 12 },
      { name: "مكتملة", type: "count", width: 10 },
      { name: "إلكتروني", type: "money" },
      { name: "عند الاستلام", type: "money" },
      { name: "المُدخل", type: "money" },
      { name: "الفرق", type: "money", flag: true },
      { name: "غير محصل", type: "money" },
      { name: "مسترد", type: "money" },
      { name: "استرداد متعثر", type: "money" },
      { name: "الموظف" },
      { name: "وقت التسجيل", type: "time" },
      { name: "الملاحظة", width: 44 },
    ],
    rows: rows.map((c) => [
      c.business_date,
      c.kind === "closed" ? "إغلاق" : "إعادة فتح",
      c.snapshot?.completed ?? null,
      c.snapshot?.electronic ?? null,
      c.snapshot?.at_pickup ?? null,
      c.declared,
      c.snapshot && c.declared !== null ? c.declared - c.snapshot.at_pickup : null,
      c.snapshot?.owed ?? null,
      c.snapshot?.refunded ?? null,
      c.snapshot?.failed ?? null,
      c.actor,
      c.created_at,
      c.note,
    ]),
  };
}

async function targetsSheet(now: number): Promise<Sheet> {
  const { rows } = await reports.targets(now);
  return {
    name: "أهداف المبيعات",
    note: "اليوم والأسبوع والشهر الحالي، لا الفترة المختارة",
    columns: [
      { name: "الهدف", width: 24 },
      { name: "المدة", width: 12 },
      { name: "المطلوب" },
      { name: "المحقق" },
      { name: "نسبة الإنجاز", type: "rate", width: 14 },
      { name: "المتبقي" },
      { name: "المطلوب يوميًا" },
    ],
    rows: rows
      .filter((r) => r.target !== null)
      .map((r) => {
        const type = typeOf[targetUnit(r.metric)];
        return [
          targetNames[r.metric],
          targetPeriodNames[r.period],
          cell(targetValue(r.metric, r.target!), type),
          cell(r.actual, type),
          r.progress?.share ?? null,
          cell(r.progress?.remaining ?? null, type),
          cell(r.progress?.perDay ?? null, type),
        ];
      }),
  };
}

const definitionsSheet = (): Sheet => ({
  name: "تعريف المؤشرات",
  columns: [
    { name: "المؤشر", width: 28 },
    { name: "التعريف", width: 110 },
  ],
  rows: [
    ...Object.values(metrics).map((m) => [m.name, m.text]),
    ...Object.values(financeDefinitions).map(([name, text]) => [name, text]),
    ["التقريب", "كل المبالغ محفوظة بالهللة، والمتوسط مقرب إلى أقرب هللة."],
    ...LIMITATIONS.map((text) => ["حدود البيانات", text]),
  ],
});

async function sheetsOf(
  key: ReportKey,
  period: Period,
  filter: ListFilter,
  list: List | undefined,
  now: number,
): Promise<Sheet[]> {
  switch (key) {
    case "full":
      return Promise.all([
        summarySheet(period, now),
        salesSheet(period, now),
        ordersSheet(period, now, "arrived"),
        paymentsSheet(period, now),
        refundsSheet(period, now),
        matchSheet(period, now),
        casesSheet(),
        productsSheets(period, now).then(([all]) => ({ ...all!, name: "التفاصيل" })),
      ]);
    case "sales":
      return Promise.all([summarySheet(period, now), salesSheet(period, now)]);
    case "orders":
      return [await ordersSheet(period, now, list ?? "arrived", filter)];
    case "products":
      return [(await productsSheets(period, now))[0]!];
    case "choices":
      return [(await productsSheets(period, now))[1]!];
    case "hours":
      return [await hoursSheet(period, now)];
    case "times":
      return [await timesSheet(period, now)];
    case "rejection":
      return rejectionSheets(period, now);
    case "customers":
      return customersSheets(period, now);
    case "payments":
      return [await paymentsSheet(period, now, filter)];
    case "refunds":
      return [await refundsSheet(period, now, filter)];
    case "match":
      return Promise.all([matchSheet(period, now), casesSheet()]);
    case "settlements":
      return [await settlementsSheet(period, now)];
    case "closing":
      return [await closingSheet(period)];
    case "targets":
      return [await targetsSheet(now)];
  }
}

const filterNames: Record<keyof ListFilter, string> = {
  kind: "نوع الطلب",
  method: "طريقة الدفع",
  reason: "السبب",
  refund: "حالة الاسترداد",
  check: "المطابقة",
  item: "المنتج",
  weekday: "اليوم",
  hour: "الساعة",
  min: "من مبلغ",
  max: "إلى مبلغ",
  search: "بحث",
};
function filterText(filter: ListFilter) {
  const value = (key: string, v: string | number) => {
    if (key === "kind") return kindName[v as keyof typeof kindName];
    if (key === "method") return v === "pickup" ? "عند الاستلام" : "إلكتروني";
    if (key === "refund") return refundName[v as keyof typeof refundName];
    if (key === "check") return { open: "فرق مفتوح", unknown: "غير مقروءة", ok: "مطابقة" }[v]!;
    if (key === "weekday") return weekdays[Number(v)]!;
    if (key === "hour") return hourName(Number(v));
    if (key === "min" || key === "max") return `${Number(v) / 100} ر.س`;
    return String(v);
  };
  return (
    Object.entries(filter)
      .filter((e): e is [string, string | number] => e[1] !== undefined)
      .map(([k, v]) => `${filterNames[k as keyof ListFilter]}: ${value(k, v)}`)
      .join("، ") || "بدون"
  );
}

export async function buildWorkbook(
  input: { report: ReportKey; period: Period; filter: ListFilter; list?: List | undefined },
  now = Date.now(),
): Promise<{ book: Workbook; rows: number }> {
  const { range, before, running } = resolve(input.period, now);
  const found = await sheetsOf(input.report, input.period, input.filter, input.list, now);
  const sheets = [...found, definitionsSheet()].map((s, i, all) =>
    input.report === "full" || all.length > 2
      ? { ...s, name: `${String(i + 1).padStart(2, "0")} — ${s.name}` }
      : s,
  );
  const { test } = await reports.testState();
  const book: Workbook = {
    title: reportList[input.report].name,
    file: `hamrah-${input.report}-${range.from}${range.to === range.from ? "" : `_${range.to}`}`,
    facts: [
      ["المطعم", "حمرة وجمرة، فرع القطيف"],
      ["الفترة", `${rangeName(range)}${running ? " (لم تنتهِ)" : ""}`],
      [
        "المقارنة",
        before ? `${rangeName(before.range)}${before.cut ? " (حتى الوقت نفسه)" : ""}` : "بدون",
      ],
      ["يوم العمل", "من 6:00 صباحًا إلى 5:59 صباح اليوم التالي، بتوقيت الرياض"],
      ["أُنشئ", riyadh(new Date(now).toISOString(), { dateStyle: "long", timeStyle: "short" })],
      ["التصفية", filterText(input.filter)],
      ["العملة", "ريال سعودي"],
      ...(test
        ? [["تنبيه", "وضع الدفع التجريبي — هذه الأرقام لا تمثل مبيعات فعلية"] as [string, string]]
        : []),
    ],
    sheets,
  };
  // The facts open the first sheet of a workbook that has a summary, and stand alone otherwise.
  return { book, rows: found.reduce((n, s) => n + s.rows.length, 0) };
}
