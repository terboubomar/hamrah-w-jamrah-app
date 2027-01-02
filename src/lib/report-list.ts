/** The reports that have real data behind them. What the system does not record is not offered. */
export const reportList = {
  full: {
    name: "التقرير المالي الشامل",
    text: "كل الأوراق في ملف واحد مع تعريف كل رقم.",
    page: "home",
  },
  sales: {
    name: "تقرير المبيعات",
    text: "الإجمالي والصافي والمتوسط لكل يوم عمل.",
    page: "reports/sales",
  },
  orders: {
    name: "تقرير الطلبات",
    text: "كل طلب وصل الفرع بحالته ودفعه ومبلغه.",
    page: "reports/records",
  },
  products: {
    name: "تقرير المنتجات",
    text: "الكمية والمبيعات والمساهمة والنمو.",
    page: "reports/products",
  },
  choices: {
    name: "تقرير الإضافات",
    text: "أكثر ما يضيفه العملاء إلى المنتجات.",
    page: "reports/products",
  },
  hours: {
    name: "تقرير ساعات الذروة",
    text: "الطلبات والمبيعات لكل يوم وساعة.",
    page: "reports/hours",
  },
  times: {
    name: "تقرير أوقات التحضير",
    text: "كل مرحلة من القبول حتى الاستلام.",
    page: "reports/operations",
  },
  rejection: {
    name: "تقرير الرفض والإلغاء",
    text: "الأسباب وقيمة الطلبات وما أُعيد منها.",
    page: "reports/operations",
  },
  customers: {
    name: "تقرير العملاء والعائدين",
    text: "الجدد والعائدون ومعدل العودة.",
    page: "reports/customers",
  },
  payments: {
    name: "تقرير المدفوعات",
    text: "كل عملية بمبلغها ورسومها وحالتها.",
    page: "payments/list",
  },
  refunds: {
    name: "تقرير الاستردادات",
    text: "المكتمل والمعلق والمتعثر.",
    page: "payments/refunds",
  },
  match: {
    name: "تقرير المطابقة المالية",
    text: "طلباتنا مقابل بيانات ميسر، مع الفروقات.",
    page: "payments/match",
  },
  settlements: {
    name: "تقرير التسويات",
    text: "ما حوّله ميسر ورسومه.",
    page: "payments/settlements",
  },
  closing: {
    name: "تقرير الإغلاق اليومي",
    text: "كل إغلاق وإعادة فتح وفروقاتها.",
    page: "payments/closing",
  },
  targets: {
    name: "تقرير أهداف المبيعات",
    text: "المحقق والمتبقي لكل هدف حالي.",
    page: "reports/targets",
  },
} as const;
export type ReportKey = keyof typeof reportList;
export const REPORT_KEYS = Object.keys(reportList) as [ReportKey, ...ReportKey[]];
