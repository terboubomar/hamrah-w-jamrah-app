import { z } from "zod";

import { formatSar } from "./orders";
import {
  addDays,
  addMonths,
  businessDate,
  dayStart,
  daysBetween,
  hourName,
  weekday,
  weekdays,
  type Range,
  type Resolved,
  type Span,
} from "./period";

// What the reports mean. The database adds up (database/reports.sql), and everything derived from its sums is here,
// so the dashboard, the detailed pages, the exports and the daily closing can only say the same thing.
// Pure code only. Money is in halalas. An average is rounded to the nearest halala, a half upwards.

/** One row of report_summary() in database/reports.sql. */
export type Summary = {
  gross: number;
  gross_orders: number;
  products: number;
  delivery: number;
  electronic: number;
  electronic_orders: number;
  at_pickup: number;
  at_pickup_orders: number;
  reversed: number;
  reversed_orders: number;
  orders: number;
  orders_total: number;
  kinds: Partial<Record<Kind, { orders: number; total: number }>>;
  arrived: number;
  completed: number;
  open: number;
  rejected: number;
  cancelled: number;
  no_show: number;
  prepare_sum: number;
  prepare_orders: number;
  prepare_invalid: number;
  customers: number;
  returning: number;
  since: string | null;
};
export type Kind = "pickup" | "car" | "delivery";
export type Step = "hour" | "day" | "week" | "month";
export type Point = {
  /** The day and hour on the business day's own clock: hour 00 is 6:00. */
  at: string;
  gross: number;
  reversed: number;
  orders: number;
  orders_total: number;
};
export type Cell = {
  day: number;
  hour: number;
  orders: number;
  total: number;
  prepare_sum: number;
  prepare_orders: number;
  finished: number;
  rejected: number;
};
export type StageKey = "accept" | "prepare" | "collect" | "handover" | "life";
export type OperationsReport = {
  arrived: number;
  stages: Partial<
    Record<
      StageKey,
      {
        orders: number;
        invalid: number;
        average: number | null;
        median: number | null;
        p90: number | null;
        over: number;
      }
    >
  >;
  groups: {
    dim: "hour" | "weekday" | "kind";
    key: string;
    finished: number;
    rejected: number;
    accept_orders: number;
    accept_avg: number | null;
    prepare_orders: number;
    prepare_avg: number | null;
    prepare_p90: number | null;
  }[];
  people: {
    actor: string;
    accept_orders: number;
    accept_avg: number | null;
    prepare_orders: number;
    prepare_avg: number | null;
  }[];
};
export type Rejection = {
  reason: string;
  outcome: "rejected" | "cancelled" | "no_show";
  orders: number;
  total: number;
  paid: number;
  refunded: number;
  owed: number;
};
export type ProductsReport = {
  orders: number;
  subtotal: number;
  products: {
    item: string;
    name: string;
    names: number;
    category: string | null;
    active: boolean | null;
    quantity: number;
    orders: number;
    total: number;
  }[];
  choices: { name: string; quantity: number; orders: number }[];
  pairs: { a: string; b: string; orders: number }[];
};
export type CustomersReport = {
  customers: number;
  new: number;
  returning: number;
  repeat: number;
  orders: number;
  total: number;
  gap_days: number | null;
  gaps: number;
  second: number;
  frequency: [number, number, number, number];
  spending: [number, number, number, number, number];
  known: number;
  quiet: [number, number, number];
  cohorts: { month: string; kept: Record<string, number> }[];
  top: {
    phone: string;
    name: string;
    orders: number;
    total: number;
    lifetime: number;
    lifetime_orders: number;
    last: string;
  }[];
};
export type Finance = {
  refunded: number;
  refunded_orders: number;
  pending: number;
  pending_orders: number;
  failed: number;
  failed_orders: number;
  owed: number;
  owed_orders: number;
  card_orders: number;
  known: number;
  fee_known: number;
  fee_final: number;
  fee: number;
  expected: number;
  expected_orders: number;
  settled: number;
  settlements: number;
  sync: {
    finished_at: string;
    from_at: string;
    to_at: string;
    settlements_ok: boolean | null;
  } | null;
  cases: number;
  case_amount: number;
};

export const LISTS = [
  "gross",
  "sales",
  "reversed",
  "refunds",
  "arrived",
  "completed",
  "rejected",
  "cancelled",
  "no_show",
  "lost",
  "prepared",
  "owed",
] as const;
export type List = (typeof LISTS)[number];
export const listNames: Record<List, string> = {
  gross: "إجمالي المبيعات",
  sales: "الطلبات المحتسبة",
  reversed: "مبيعات أُلغيت بعد الدفع",
  refunds: "الاستردادات",
  arrived: "الطلبات الواردة",
  completed: "الطلبات المكتملة",
  rejected: "الطلبات المرفوضة",
  cancelled: "طلبات ألغاها العميل",
  no_show: "لم يحضر العميل",
  lost: "الرفض والإلغاء",
  prepared: "سجل أوقات التحضير",
  owed: "مبالغ لم تُحصَّل بعد",
};

const halalas = z.number().int().min(0).max(100_000_000);
export const listFilter = z
  .object({
    kind: z.enum(["pickup", "car", "delivery"]),
    method: z.enum(["electronic", "pickup"]),
    reason: z.string().max(200),
    /** «none»: paid, and nothing to give back. */
    refund: z.enum(["none", "pending", "completed", "failed"]),
    check: z.enum(["open", "unknown", "ok"]),
    item: z.string().max(80),
    weekday: z.number().int().min(0).max(6),
    hour: z.number().int().min(0).max(23),
    min: halalas,
    max: halalas,
    /** An order number, a payment reference or a phone number. The whole of it. */
    search: z.string().trim().min(1).max(100),
  })
  .partial();
export type ListFilter = z.infer<typeof listFilter>;

export type Found = {
  id: string;
  order_no: number;
  customer_name: string;
  customer_phone: string;
  kind: Kind;
  method: "electronic" | "pickup";
  outcome: "open" | "completed" | "rejected" | "cancelled" | "no_show";
  status: "new" | "accepted" | "ready" | "collected" | "rejected";
  payment_status: "paid" | "refunded" | "refund_failed";
  payment_id: string;
  refund_state: "pending" | "completed" | "failed" | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  reject_reason: string | null;
  prepare_s: number | null;
  accept_s: number | null;
  at: string;
  closed_at: string | null;
  known: boolean;
  refunded: number | null;
  settlement_id: string | null;
  fee: number | null;
  fee_final: boolean;
  difference: MatchKind | null;
  attempts: number | null;
  refund_by: string | null;
  refunded_at: string | null;
};
export type FoundPage = {
  total: number;
  sum: number;
  products: number;
  delivery: number;
  rows: Found[];
};

// Reconciliation.

export const matchNames = {
  MATCHED: "مطابق",
  AMOUNT_MISMATCH: "فرق في المبلغ",
  PAYMENT_NOT_FOUND: "عملية دفع غير موجودة",
  ORDER_NOT_FOUND: "طلب غير موجود",
  DUPLICATE_REFERENCE: "مرجع مكرر",
  REFUND_MISMATCH: "فرق في الاسترداد",
  PENDING_REFUND: "استرداد معلق",
  UNEXPECTED_PAYMENT: "دفعة غير متوقعة",
  SETTLEMENT_MISMATCH: "فرق في التسوية",
  INSUFFICIENT_DATA: "بيانات غير مكتملة",
} as const;
export type MatchKind = keyof typeof matchNames;
export const matchReasons: Record<MatchKind, string> = {
  MATCHED: "المبلغ والمرجع والاسترداد متطابقة مع ميسر.",
  AMOUNT_MISMATCH: "مبلغ العملية في ميسر لا يساوي مبلغ الطلب.",
  PAYMENT_NOT_FOUND: "الطلب مدفوع عندنا، ولا توجد له عملية ناجحة في ميسر.",
  ORDER_NOT_FOUND: "عملية ناجحة في ميسر لا يقابلها أي طلب عندنا.",
  DUPLICATE_REFERENCE: "مرجع الدفع نفسه مسجل على أكثر من طلب.",
  REFUND_MISMATCH: "المبلغ المسترد في ميسر لا يساوي المسجل عندنا.",
  PENDING_REFUND: "الطلب مرفوض والمبلغ ما زال عند ميسر.",
  UNEXPECTED_PAYMENT: "دفعة ناجحة في ميسر لم تُسجَّل على طلبها، أو دفعة ثانية للطلب نفسه.",
  SETTLEMENT_MISMATCH: "مبلغ التسوية لا يساوي المبلغ ناقص الرسوم.",
  INSUFFICIENT_DATA: "لم تُقرأ بيانات ميسر لهذه الفترة بعد.",
};
export const severity = (kind: MatchKind): Severity =>
  kind === "MATCHED" || kind === "INSUFFICIENT_DATA"
    ? "info"
    : kind === "PENDING_REFUND"
      ? "warning"
      : "critical";

export type Match = {
  kind: MatchKind;
  reference: string;
  order_id: string | null;
  order_no: number | null;
  at: string;
  expected: number | null;
  actual: number | null;
};
export type MatchPage = {
  counts: Partial<Record<MatchKind, { orders: number; total: number }>>;
  total: number;
  rows: Match[];
};

export const CASE_STATES = ["new", "reviewing", "verified", "resolved", "needs_data"] as const;
export type CaseState = (typeof CASE_STATES)[number];
export const caseNames: Record<CaseState, string> = {
  new: "جديد",
  reviewing: "قيد المراجعة",
  verified: "تم التحقق",
  resolved: "تمت المعالجة",
  needs_data: "يحتاج بيانات إضافية",
};
export type Case = {
  id: number;
  kind: MatchKind;
  reference: string;
  order_id: string | null;
  order_no: number | null;
  expected: number | null;
  actual: number | null;
  status: CaseState;
  detected_at: string;
  events: {
    id: number;
    status: CaseState;
    note: string | null;
    actor: string;
    created_at: string;
  }[];
};

export type Settlement = {
  id: string;
  amount: number;
  fee: number;
  created_at: string;
  lines: number;
  found: number;
  total: number;
  fees: number;
};

// Derived figures.

/** Null instead of a made-up number when there is nothing to divide by. */
export const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null);
export const average = (sum: number, count: number) => (count > 0 ? Math.round(sum / count) : null);

export const netSales = (s: Pick<Summary, "gross" | "reversed">) => s.gross - s.reversed;
/** Orders that ended, one way or another. Open ones would make every rate look better than it is. */
export const finished = (s: Summary) => s.completed + s.rejected + s.cancelled + s.no_show;

export type Unit = "money" | "count" | "rate" | "seconds";
export type MetricKey =
  | "gross"
  | "orders"
  | "average"
  | "net"
  | "completed"
  | "prepare"
  | "rejection"
  | "returning"
  | "products"
  | "delivery"
  | "completion"
  | "cancellation"
  | "no_show"
  | "customers";

type Metric = {
  name: string;
  unit: Unit;
  /** Which way is good news. */
  better: "up" | "down";
  /** The orders behind the figure. */
  list: List | null;
  value: (s: Summary) => number | null;
  /** The whole definition: what is in, what is out, and which time decides the day. */
  text: string;
};

export const metrics: Record<MetricKey, Metric> = {
  gross: {
    name: "إجمالي المبيعات",
    unit: "money",
    better: "up",
    list: "gross",
    value: (s) => s.gross,
    text: "مبالغ كل الطلبات التي دُفعت في الفترة، مع رسوم التوصيل، وقبل طرح ما رُفض بعد الدفع. يوم الطلب الإلكتروني هو وقت تأكيد الدفع، ويوم الدفع عند الاستلام هو وقت استلام العميل. لا تدخل الطلبات غير المدفوعة.",
  },
  orders: {
    name: "عدد الطلبات المحتسبة",
    unit: "count",
    better: "up",
    list: "sales",
    value: (s) => s.orders,
    text: "الطلبات التي دُفعت في الفترة ولم تُرفض. طلب الدفع عند الاستلام يُحسب بعد استلامه فقط.",
  },
  average: {
    name: "متوسط قيمة الطلب",
    unit: "money",
    better: "up",
    list: "sales",
    value: (s) => average(s.orders_total, s.orders),
    text: "مجموع مبالغ الطلبات المحتسبة مقسومًا على عددها، مقربًا إلى أقرب هللة.",
  },
  net: {
    name: "صافي المبيعات",
    unit: "money",
    better: "up",
    list: "gross",
    value: netSales,
    text: "إجمالي المبيعات ناقص مبالغ الطلبات المدفوعة إلكترونيًا التي رُفضت في الفترة. الخصم يُسجل يوم الرفض مرة واحدة، سواء اكتمل الاسترداد أم لا. ليس صافي ربح ولا مبلغ تحويل بنكي.",
  },
  completed: {
    name: "الطلبات المكتملة",
    unit: "count",
    better: "up",
    list: "completed",
    value: (s) => s.completed,
    text: "الطلبات التي وصلت الفرع في الفترة واستلمها العميل أو المندوب.",
  },
  prepare: {
    name: "متوسط وقت التحضير",
    unit: "seconds",
    better: "down",
    list: "prepared",
    value: (s) => average(s.prepare_sum, s.prepare_orders),
    text: "الوقت من قبول الطلب إلى جاهزيته. لا يدخل فيه انتظار الدفع ولا انتظار العميل. الطلبات الناقصة الوقت أو غير المنطقية مستبعدة.",
  },
  rejection: {
    name: "نسبة الرفض",
    unit: "rate",
    better: "down",
    list: "rejected",
    value: (s) => ratio(s.rejected, finished(s)),
    text: "الطلبات التي رفضها الفرع من كل الطلبات المنتهية التي وصلت في الفترة. إلغاء العميل وعدم حضوره محسوبان وحدهما.",
  },
  returning: {
    name: "العملاء العائدون",
    unit: "count",
    better: "up",
    list: null,
    value: (s) => s.returning,
    text: "عملاء اشتروا في الفترة وكان لهم شراء قبل بدايتها في كل السجل. العميل هو رقم جواله.",
  },
  products: {
    name: "مبيعات المنتجات",
    unit: "money",
    better: "up",
    list: "gross",
    value: (s) => s.products,
    text: "إجمالي المبيعات بدون رسوم التوصيل. يشمل أسعار الإضافات لأنها جزء من سعر المنتج في الطلب.",
  },
  delivery: {
    name: "إيراد التوصيل",
    unit: "money",
    better: "up",
    list: "gross",
    value: (s) => s.delivery,
    text: "رسوم التوصيل المدفوعة في الفترة ضمن إجمالي المبيعات.",
  },
  completion: {
    name: "نسبة الإكمال",
    unit: "rate",
    better: "up",
    list: "completed",
    value: (s) => ratio(s.completed, finished(s)),
    text: "الطلبات المكتملة من كل الطلبات المنتهية التي وصلت في الفترة.",
  },
  cancellation: {
    name: "نسبة إلغاء العميل",
    unit: "rate",
    better: "down",
    list: "cancelled",
    value: (s) => ratio(s.cancelled, finished(s)),
    text: "الطلبات التي ألغاها العميل من كل الطلبات المنتهية.",
  },
  no_show: {
    name: "نسبة عدم الحضور",
    unit: "rate",
    better: "down",
    list: "no_show",
    value: (s) => ratio(s.no_show, finished(s)),
    text: "الطلبات التي لم يحضر صاحبها من كل الطلبات المنتهية.",
  },
  customers: {
    name: "عدد العملاء",
    unit: "count",
    better: "up",
    list: null,
    value: (s) => s.customers,
    text: "أرقام الجوال المختلفة التي لها طلب محتسب في الفترة.",
  },
};

/** Money definitions that are not a figure of report_summary(). Shown in the payments pages and in every export. */
export const financeDefinitions = {
  collected: [
    "إجمالي المبالغ المحصلة",
    "المدفوعات الإلكترونية والتحصيل عند الاستلام في الفترة، قبل الاسترداد والرسوم.",
  ],
  electronic: [
    "المدفوعات الإلكترونية",
    "طلبات أكد الخادم دفعها مع ميسر، بوقت التأكيد. تشمل ما رُفض لاحقًا، ويُطرح استرداده وحده.",
  ],
  at_pickup: [
    "التحصيل عند الاستلام",
    "طلبات دفعها العميل في الفرع، بوقت الاستلام. لا نعرف إن كانت نقدًا أم بطاقة.",
  ],
  owed: [
    "المبالغ غير المحصلة",
    "طلبات دفع عند الاستلام ما زالت مفتوحة الآن، أيًا كانت الفترة المختارة.",
  ],
  refunded: [
    "الاستردادات المكتملة",
    "مبالغ أعادها ميسر في الفترة، بوقت اكتمال الاسترداد. طلب لم يُدفع ثم أُلغي ليس استردادًا.",
  ],
  pending: [
    "الاستردادات المعلقة",
    "طلبات مدفوعة رُفضت ولم يُعرف مصير استردادها بعد، حتى نهاية الفترة.",
  ],
  failed: ["الاستردادات المتعثرة", "طلبات مدفوعة رُفضت وفشل استردادها، حتى نهاية الفترة."],
  fee: [
    "رسوم بوابة الدفع",
    "من ميسر مع ضريبتها: النهائية من كشف التسوية، وقبل التسوية تقدير ميسر نفسه.",
  ],
  net: [
    "صافي التحصيل",
    "المبالغ المحصلة ناقص الاستردادات المكتملة ورسوم البوابة. يظهر فقط عندما تُعرف رسوم كل العمليات.",
  ],
  expected: [
    "التسويات المتوقعة",
    "عمليات الفترة التي لم تدخل تسوية بعد: المبلغ ناقص الرسوم المقدرة. تقدير، والعمليات المستردة خارجه.",
  ],
  settled: [
    "التسويات الفعلية",
    "ما يقول ميسر إنه حوّله في الفترة بعد رسوم التحويل. لا يعني أنه وصل إلى البنك.",
  ],
  differences: [
    "فروقات التسوية",
    "مجموع الفروقات المالية التي لم تُغلق بعد، ومنها مبالغ لم تُعَد للعملاء.",
  ],
} as const satisfies Record<string, readonly [string, string]>;

export const LIMITATIONS = [
  "الأسعار كما هي في الطلب. لا توجد في النظام خصومات ولا ضريبة مفصولة، فلا تُستنتج منها ضريبة.",
  "تكلفة المنتجات غير مسجلة، فلا يُحسب ربح ولا هامش.",
  "وقت الدفع الإلكتروني هو وقت تأكيد الخادم، وقد يتأخر دقائق عن وقت الدفع عند ميسر.",
  "تاريخ الموظفين والاستردادات مسجل منذ 2 يناير 2027. قبله يُستخدم وقت الرفض بدل وقت الاسترداد.",
  "لا يوجد سجل لساعات إغلاق الفرع، فالساعة بلا طلبات قد تكون مغلقة.",
];

export type FinanceKey = keyof typeof financeDefinitions;
export type FinanceFigure = {
  key: FinanceKey;
  /** Null: not known. Never shown as zero. */
  value: number | null;
  /** Why it is not known. */
  reason?: string;
  estimate?: boolean;
  /** Known only until this moment, because the period goes on. */
  upTo?: string;
};
/** Every figure of the payments summary, with the reason where there is none. */
export function financeFigures(
  s: Summary,
  f: Finance,
  span: Span,
  running: boolean,
): FinanceFigure[] {
  const unread = f.card_orders - f.fee_known;
  const noFee = unread
    ? `رسوم ${unread} من ${f.card_orders} عملية غير معروفة، والمعروف منها ${sar(f.fee)} ر.س. حدّث بيانات ميسر من صفحة المطابقة.`
    : null;
  // A period that still runs is known up to the last reading, and the figure says so.
  const until = f.sync ? Date.parse(f.sync.to_at) : 0;
  const covers =
    f.sync && Date.parse(f.sync.from_at) <= span.from && until >= (running ? span.from : span.to);
  const noSettlement = !covers
    ? "لم تُقرأ بيانات ميسر لهذه الفترة. حدّثها من صفحة المطابقة."
    : f.sync!.settlements_ok
      ? null
      : "مفتاح ميسر الحالي لا يسمح بقراءة التسويات. يلزم تفعيلها من ميسر.";
  const known = (key: FinanceKey, value: number, reason: string | null, estimate = false) =>
    reason ? { key, value: null, reason } : { key, value, ...(estimate && { estimate }) };
  return [
    { key: "collected", value: s.gross },
    { key: "electronic", value: s.electronic },
    { key: "at_pickup", value: s.at_pickup },
    { key: "owed", value: f.owed },
    { key: "refunded", value: f.refunded },
    { key: "pending", value: f.pending },
    { key: "failed", value: f.failed },
    known("fee", f.fee, noFee, f.fee_final < f.card_orders),
    known("net", s.gross - f.refunded - f.fee, noFee, f.fee_final < f.card_orders),
    known("expected", f.expected, noFee ?? noSettlement, true),
    {
      ...known("settled", f.settled, noSettlement),
      ...(!noSettlement && until < span.to && { upTo: f.sync!.to_at }),
    },
    known(
      "differences",
      f.case_amount,
      f.sync ? null : "لم تُقرأ بيانات ميسر بعد، فلا يمكن إيجاد الفروقات.",
    ),
  ];
}

// Comparison.

export type Change = {
  /** Null when one side has no value. */
  difference: number | null;
  /** Null for rates, and when the value before was zero. */
  percent: number | null;
  tone: "good" | "bad" | "same" | "none";
  text: string;
};

const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
export const oneDecimal = (n: number) => (Math.round(Math.abs(n) * 10) / 10).toString();

export function spanName(seconds: number) {
  const total = Math.round(seconds);
  if (total < 60) return `${total} ث`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return total % 60 ? `${minutes} د ${total % 60} ث` : `${minutes} د`;
  return minutes % 60
    ? `${Math.floor(minutes / 60)} س ${minutes % 60} د`
    : `${Math.floor(minutes / 60)} س`;
}
export const grouped = (n: number) => n.toLocaleString("en-US");
export const sar = (halalas: number) => {
  const [whole, part] = formatSar(Math.abs(halalas)).split(".");
  return `${halalas < 0 ? "−" : ""}${grouped(Number(whole))}${part ? `.${part}` : ""}`;
};
export const percentName = (rate: number) => `${oneDecimal(rate * 100)}%`;

export function show(unit: Unit, value: number | null) {
  if (value === null) return "—";
  if (unit === "money") return `${sar(value)} ر.س`;
  if (unit === "rate") return percentName(value);
  if (unit === "seconds") return spanName(value);
  return grouped(value);
}

export function change(
  now: number | null,
  before: number | null,
  unit: Unit,
  better: "up" | "down",
): Change {
  const nothing = { difference: null, percent: null, tone: "none" as const };
  if (now === null) return { ...nothing, text: "لا توجد بيانات كافية في هذه الفترة" };
  if (before === null) return { ...nothing, text: "لا توجد بيانات كافية في فترة المقارنة" };
  const difference = now - before;
  if (difference === 0)
    return { difference, percent: unit === "rate" ? null : 0, tone: "same", text: "بدون تغيير" };
  const tone = difference > 0 === (better === "up") ? "good" : "bad";
  const size =
    unit === "rate"
      ? `${sign(difference)}${oneDecimal(difference * 100)} نقطة مئوية`
      : `${sign(difference)}${show(unit, Math.abs(difference))}`;
  if (unit === "rate") return { difference, percent: null, tone, text: size };
  // From nothing to something has no percentage.
  if (before === 0) return { difference, percent: null, tone, text: `${size}، وكانت صفرًا` };
  const percent = (difference / before) * 100;
  return { difference, percent, tone, text: `${size} (${sign(percent)}${oneDecimal(percent)}%)` };
}

/** The steps of the chart that fit the length of the period. */
export function stepsFor(range: Range): Step[] {
  const days = daysBetween(range.from, range.to) + 1;
  if (days <= 2) return ["hour"];
  if (days <= 7) return ["day", "hour"];
  if (days <= 31) return ["day", "week"];
  if (days <= 120) return ["week", "day", "month"];
  return ["month", "week"];
}

// Peak hours.

/** Fewer than this says nothing about a rate or a time. */
export const MIN_SAMPLE = 10;
export type HeatMetric = "orders" | "total" | "prepare" | "rejection" | "average";
export const heatNames: Record<HeatMetric, string> = {
  orders: "عدد الطلبات",
  total: "المبيعات",
  prepare: "متوسط التحضير",
  rejection: "نسبة الرفض",
  average: "متوسط الطلب",
};
export const heatUnits: Record<HeatMetric, Unit> = {
  orders: "count",
  total: "money",
  prepare: "seconds",
  rejection: "rate",
  average: "money",
};
export function heatValue(cell: Cell, metric: HeatMetric): number | null {
  if (metric === "orders") return cell.orders;
  if (metric === "total") return cell.total;
  if (metric === "average") return average(cell.total, cell.orders);
  if (metric === "prepare") return average(cell.prepare_sum, cell.prepare_orders);
  return ratio(cell.rejected, cell.finished);
}
const empty = { orders: 0, total: 0, prepare_sum: 0, prepare_orders: 0, finished: 0, rejected: 0 };
function gather(cells: Cell[], key: "day" | "hour") {
  const rows = new Map<number, Cell>();
  for (const cell of cells) {
    const row = rows.get(cell[key]) ?? { day: cell.day, hour: cell.hour, ...empty };
    for (const field of Object.keys(empty) as (keyof typeof empty)[]) row[field] += cell[field];
    rows.set(cell[key], row);
  }
  return [...rows.values()];
}
const most = (cells: Cell[], value: (c: Cell) => number | null) =>
  cells.reduce<Cell | null>(
    (best, c) => ((value(c) ?? 0) > 0 && (best === null || value(c)! > value(best)!) ? c : best),
    null,
  );
/** Null for anything without enough orders behind it. */
export function peaks(cells: Cell[]) {
  const orders = cells.reduce((n, c) => n + c.orders, 0);
  const enough = orders >= MIN_SAMPLE;
  const hours = gather(cells, "hour");
  return {
    cell: enough ? most(cells, (c) => c.orders) : null,
    hour: enough ? most(hours, (c) => c.orders) : null,
    day: enough ? most(gather(cells, "day"), (c) => c.orders) : null,
    revenue: enough ? most(hours, (c) => c.total) : null,
    slowest: most(
      hours.filter((c) => c.prepare_orders >= MIN_SAMPLE),
      (c) => heatValue(c, "prepare"),
    ),
    rejected: most(
      hours.filter((c) => c.finished >= MIN_SAMPLE),
      (c) => heatValue(c, "rejection"),
    ),
  };
}
export const hourSpan = (hour: number) => `بين ${hourName(hour)} و${hourName(hour + 1)}`;

// Targets.

export const TARGETS = ["sales", "orders", "average", "rejection", "prepare"] as const;
export type TargetMetric = (typeof TARGETS)[number];
export const TARGET_PERIODS = ["day", "week", "month"] as const;
export type TargetPeriod = (typeof TARGET_PERIODS)[number];
export const targetNames: Record<TargetMetric, string> = {
  sales: "صافي المبيعات",
  orders: "عدد الطلبات",
  average: "متوسط قيمة الطلب",
  rejection: "أعلى نسبة رفض",
  prepare: "أعلى متوسط تحضير",
};
export const targetPeriodNames: Record<TargetPeriod, string> = {
  day: "يومي",
  week: "أسبوعي",
  month: "شهري",
};
export type Target = {
  id: number;
  metric: TargetMetric;
  period: TargetPeriod;
  value: number | null;
  valid_from: string;
  actor: string;
  created_at: string;
};
export const targetInput = z.object({
  metric: z.enum(TARGETS),
  period: z.enum(TARGET_PERIODS),
  /** Halalas, orders, hundredths of a percent or seconds. Null ends the target. */
  value: z.number().int().min(1).max(1_000_000_000).nullable(),
});

/** The whole day, week or month this business day is in. */
export function targetRange(period: TargetPeriod, date: string): Range {
  if (period === "day") return { from: date, to: date };
  if (period === "week") {
    const from = addDays(date, -weekday(date));
    return { from, to: addDays(from, 6) };
  }
  const from = `${date.slice(0, 7)}-01`;
  return { from, to: addDays(addMonths(from, 1), -1) };
}
/** The target a period had. One set later does not reach back: it starts with the period it was set in. */
export function targetFor(
  list: Target[],
  metric: TargetMetric,
  period: TargetPeriod,
  date: string,
) {
  const start = targetRange(period, date).from;
  return (
    list
      .filter((t) => t.metric === metric && t.period === period && t.valid_from <= start)
      .sort((a, b) => a.valid_from.localeCompare(b.valid_from) || a.id - b.id)
      .at(-1)?.value ?? null
  );
}
export const targetActual = (metric: TargetMetric, s: Summary): number | null =>
  metric === "sales"
    ? netSales(s)
    : metric === "orders"
      ? s.orders
      : metric === "average"
        ? average(s.orders_total, s.orders)
        : metric === "prepare"
          ? average(s.prepare_sum, s.prepare_orders)
          : ratio(s.rejected, finished(s));
/** In the unit `show` expects. */
export const targetValue = (metric: TargetMetric, value: number) =>
  metric === "rejection" ? value / 10_000 : value;
export const targetUnit = (metric: TargetMetric): Unit =>
  metric === "orders"
    ? "count"
    : metric === "rejection"
      ? "rate"
      : metric === "prepare"
        ? "seconds"
        : "money";

export function progress(
  metric: TargetMetric,
  target: number,
  actual: number | null,
  range: Range,
  now: number,
) {
  const goal = targetValue(metric, target);
  const sums = metric === "sales" || metric === "orders";
  const most = metric === "rejection" || metric === "prepare";
  const days = daysBetween(range.from, range.to) + 1;
  const today = businessDate(now);
  // Today still counts as a day to sell on.
  const left = today > range.to ? 0 : Math.min(days, daysBetween(today, range.to) + 1);
  const remaining = sums ? Math.max(0, goal - (actual ?? 0)) : null;
  const met = actual !== null && (most ? actual <= goal : actual >= goal);
  const elapsed = Math.min(1, Math.max(0, (now - dayStart(range.from)) / (days * 86_400_000)));
  return {
    goal,
    actual,
    met,
    share: sums || metric === "average" ? ratio(actual ?? 0, goal) : null,
    remaining,
    daysLeft: left,
    perDay: remaining && left ? Math.ceil(remaining / left) : null,
    /** An estimate: what the period ends at if the rest goes like the part so far. */
    pace:
      sums && left > 0 && days > 1 && elapsed >= 0.1 ? Math.round((actual ?? 0) / elapsed) : null,
  };
}

// Alerts and insights. Plain rules on the figures above, each with the number behind it.

export type Severity = "critical" | "warning" | "info";
export const severityNames: Record<Severity, string> = {
  critical: "حرج",
  warning: "تنبيه",
  info: "معلومة",
};
export type Alert = {
  id: string;
  severity: Severity;
  text: string;
  reason: string;
  /** Which time the alert is about. */
  when: string;
  action: string;
  /** Page and its own settings. The period is added by the panel. */
  to: string;
};

export type AlertData = {
  now: Summary;
  before: Summary | null;
  finance: Finance;
  /** Open orders past the limits of the operations settings. */
  late: number;
  waiting: number;
  soldOut: string[];
  missingClosings: string[];
  targets: { metric: TargetMetric; period: TargetPeriod; met: boolean; text: string }[];
  /** Milliseconds. */
  clock: number;
  test: boolean;
};

const arabicCount = (n: number, one: string, two: string, few: string, many: string) =>
  n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const ordersCount = (n: number) => arabicCount(n, "طلب واحد", "طلبان", "طلبات", "طلبًا");

export function alerts(d: AlertData): Alert[] {
  const found: Alert[] = [];
  const add = (severity: Severity, id: string, rest: Omit<Alert, "id" | "severity">) =>
    found.push({ id, severity, ...rest });
  const f = d.finance;
  if (f.failed_orders)
    add("critical", "failed", {
      text: `استردادات متعثرة: ${ordersCount(f.failed_orders)} بمبلغ ${sar(f.failed)} ر.س`,
      reason: "رُفضت الطلبات ولم يعد المبلغ إلى العملاء.",
      when: "حتى نهاية الفترة",
      action: "راجع الاستردادات",
      to: "payments/refunds?refund=failed",
    });
  if (f.cases)
    add("critical", "cases", {
      text: `فروقات مالية مفتوحة: ${f.cases} بمجموع ${sar(f.case_amount)} ر.س`,
      reason: "اختلفت بيانات ميسر عن الطلبات.",
      when: "كل الفترات",
      action: "افتح الفروقات",
      to: "payments/cases",
    });
  if (f.pending_orders)
    add("warning", "pending", {
      text: `استردادات معلقة: ${ordersCount(f.pending_orders)} بمبلغ ${sar(f.pending)} ر.س`,
      reason: "رُفضت الطلبات ولم يُسجل اكتمال الاسترداد ولا فشله.",
      when: "حتى نهاية الفترة",
      action: "راجع الاستردادات",
      to: "payments/refunds?refund=pending",
    });
  if (d.late)
    add("warning", "late", {
      text: `طلبات متأخرة الآن: ${d.late}`,
      reason: "تجاوزت الحد الحرج في إعدادات التشغيل.",
      when: "الآن",
      action: "افتح الطلبات",
      to: "orders",
    });
  if (d.waiting)
    add("info", "waiting", {
      text: `طلبات جاهزة تنتظر الاستلام: ${d.waiting}`,
      reason: "جاهزة ولم يستلمها العميل أو المندوب.",
      when: "الآن",
      action: "افتح الطلبات",
      to: "orders",
    });
  if (d.soldOut.length)
    add("warning", "soldout", {
      text: `من الأكثر مبيعًا وغير متوفر الآن: ${d.soldOut.slice(0, 3).join("، ")}`,
      reason: "المنتج متوقف في القائمة، فلا يستطيع العميل طلبه.",
      when: "الآن",
      action: "افتح المنتجات",
      to: "menu",
    });
  const nowRate = metrics.rejection.value(d.now);
  const oldRate = d.before && metrics.rejection.value(d.before);
  if (
    d.before &&
    nowRate !== null &&
    oldRate !== null &&
    Math.min(finished(d.now), finished(d.before)) >= MIN_SAMPLE &&
    nowRate - oldRate >= 0.02
  )
    add("warning", "rejection", {
      text: `ارتفعت نسبة الرفض من ${percentName(oldRate)} إلى ${percentName(nowRate)}`,
      reason: `رفض الفرع ${ordersCount(d.now.rejected)} من ${finished(d.now)}.`,
      when: "الفترة المختارة مقارنة بما قبلها",
      action: "راجع الأسباب",
      to: "reports/operations",
    });
  const prepare = d.before && compareValue("prepare", d);
  if (
    prepare?.percent &&
    prepare.percent >= 10 &&
    Math.min(d.now.prepare_orders, d.before!.prepare_orders) >= MIN_SAMPLE
  )
    add("warning", "prepare", {
      text: `ارتفع متوسط وقت التحضير بنسبة ${oneDecimal(prepare.percent)}% مقارنة بفترة المقارنة`,
      reason: `المتوسط الآن ${show("seconds", metrics.prepare.value(d.now))}.`,
      when: "الفترة المختارة مقارنة بما قبلها",
      action: "افتح التشغيل",
      to: "reports/operations",
    });
  for (const t of d.targets)
    if (!t.met)
      add("warning", `target-${t.metric}-${t.period}`, {
        text: `${targetNames[t.metric]} (${targetPeriodNames[t.period]}) لم يصل إلى الهدف: ${t.text}`,
        reason: "مقارنة بالهدف الذي حدده المدير.",
        when: "آخر فترة انتهت",
        action: "افتح الأهداف",
        to: "reports/targets",
      });
  if (d.missingClosings.length)
    add("info", "closing", {
      text: `أيام لم تُغلق: ${d.missingClosings.length}`,
      reason: "لها مبيعات ولم يسجل أحد إغلاقها.",
      when: "آخر 7 أيام",
      action: "افتح الإغلاق اليومي",
      to: "payments/closing",
    });
  const read = f.sync && Date.parse(f.sync.finished_at);
  if (f.card_orders && f.known < f.card_orders)
    add("info", "unread", {
      text: `لم تُقارن مع ميسر: ${ordersCount(f.card_orders - f.known)}`,
      reason: "رسومها وحالتها عند ميسر غير معروفة بعد.",
      when: "الفترة المختارة",
      action: "افتح المطابقة",
      to: "payments/match",
    });
  else if (f.card_orders && read && d.clock - read > 86_400_000)
    add("info", "stale", {
      text: "آخر قراءة لبيانات ميسر قبل أكثر من يوم",
      reason: "قد تكون الرسوم والاستردادات والتسويات تغيرت.",
      when: "الآن",
      action: "افتح المطابقة",
      to: "payments/match",
    });
  if (d.now.prepare_invalid >= MIN_SAMPLE)
    add("info", "times", {
      text: `أوقات تحضير غير منطقية: ${ordersCount(d.now.prepare_invalid)}`,
      reason: "استُبعدت من المتوسط.",
      when: "الفترة المختارة",
      action: "افتح التشغيل",
      to: "reports/operations",
    });
  const order: Severity[] = ["critical", "warning", "info"];
  return found.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
}

const compareValue = (key: MetricKey, d: Pick<AlertData, "now" | "before">) => {
  const m = metrics[key];
  return change(m.value(d.now), d.before ? m.value(d.before) : null, m.unit, m.better);
};

/** Sentences about the period. Each needs enough orders on both sides, and none says why it happened. */
export function insights(now: Summary, before: Summary | null, cells: Cell[]): string[] {
  const found: string[] = [];
  const enough = before && Math.min(now.orders, before.orders) >= MIN_SAMPLE;
  if (enough) {
    const net = compareValue("net", { now, before });
    if (net.percent !== null && Math.abs(net.percent) >= 1)
      found.push(
        `${net.percent > 0 ? "ارتفع" : "انخفض"} صافي المبيعات بنسبة ${oneDecimal(net.percent)}% مقارنة بفترة المقارنة.`,
      );
    const avg = compareValue("average", { now, before });
    if (avg.difference !== null && Math.abs(avg.difference) >= 50)
      found.push(
        `${avg.difference > 0 ? "ارتفع" : "انخفض"} متوسط قيمة الطلب بمقدار ${sar(Math.abs(avg.difference))} ر.س.`,
      );
  }
  const peak = peaks(cells).cell;
  if (peak)
    found.push(`أعلى عدد طلبات خلال الفترة كان يوم ${weekdays[peak.day]!} ${hourSpan(peak.hour)}.`);
  return found;
}

/** What limits this period's figures, in words. Empty when nothing does. */
export function periodNotes(period: Resolved, since: string | null): string[] {
  const notes: string[] = [];
  if (period.running) notes.push("الفترة لم تنتهِ بعد، والأرقام حتى الآن.");
  if (period.before?.cut) notes.push("فترة المقارنة محسوبة حتى الوقت نفسه، لا كاملة.");
  const length = (r: Range) => daysBetween(r.from, r.to) + 1;
  if (period.before && !period.before.cut && length(period.range) !== length(period.before.range))
    notes.push(
      `عدد الأيام مختلف: ${length(period.range)} مقابل ${length(period.before.range)} في المقارنة.`,
    );
  const first = since && Date.parse(since);
  if (first && period.before && period.before.span.from < dayStart(businessDate(first)))
    notes.push("السجل يبدأ بعد بداية فترة المقارنة، فالمقارنة ناقصة.");
  return notes;
}
