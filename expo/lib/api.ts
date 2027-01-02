// The app talks only to the website's /api/public routes. It holds no keys and never touches the database.
const PROJECT = "a197e743-4db2-4ab9-8761-d7f9b2e2dd7f";
export const BASE =
  process.env.EXPO_PUBLIC_API_URL ??
  // Lovable's always-on address for the latest synced code. The published address (without "-dev") answers 404 until
  // the website is published: switch to it before the store release.
  `https://project--${PROJECT}-dev.lovable.app`;

export type MenuChoice = { id: string; name: string; price: number };
export type MenuOption = { id: string; name: string; min: number; max: number; choices: MenuChoice[] };
export type MenuItem = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  calories?: number | null;
  options: MenuOption[];
};
export type Menu = {
  settings: {
    is_open: boolean;
    delivery_enabled: boolean;
    delivery_fee: number;
    /** When a closed branch takes orders again, if the branch has said so. */
    reopens_at?: string | null;
    /** How long an order takes now. Only while the branch is busy. */
    busy_minutes?: number | null;
  };
  categories: { id: string; name: string }[];
  items: MenuItem[];
  paymentReady: boolean;
  testMode: boolean;
  /** True once the website can text sign-in codes. */
  signIn?: boolean;
};
export type CustomerOrder = {
  orderNo: number;
  status: "new" | "accepted" | "ready" | "collected" | "rejected";
  paymentStatus: "pending" | "paid" | "refunded" | "refund_failed";
  /** Ordered by phone, to be paid at the branch. */
  payAtPickup?: boolean;
  paymentExpired: boolean;
  paymentUrl: string | null;
  fulfilment: "pickup" | "delivery";
  items: { item_id?: string; name: string; quantity: number; choices: string[]; note?: string; total: number }[];
  deliveryFee: number;
  total: number;
  rejectReason: string | null;
  /** When each step happened. */
  times?: Record<"new" | "accepted" | "ready" | "collected", string | null>;
  /** Names this order to the notification service. Null until the website can send notifications. */
  pushId?: string | null;
};
export type NewOrder = {
  requestId: string;
  name: string;
  phone: string;
  session?: string;
  fulfilment: "pickup" | "delivery";
  address?: string;
  note?: string;
  items: { itemId: string; quantity: number; choiceIds: string[]; note?: string }[];
};

const messages: Record<string, string> = {
  store_closed: "الفرع لا يستقبل الطلبات الآن. حاول لاحقًا.",
  payment_unavailable: "الدفع غير متاح الآن. حاول لاحقًا.",
  delivery_unavailable: "التوصيل غير متاح الآن. اختر الاستلام من الفرع.",
  item_unavailable: "أحد الأصناف لم يعد متوفرًا. راجع سلتك.",
  invalid_choices: "تغيّرت خيارات أحد الأصناف. احذفه من السلة وأضفه من جديد.",
  too_many_attempts: "محاولات كثيرة. انتظر ربع ساعة ثم حاول مجددًا.",
  invalid_input: "راجع الاسم ورقم الجوال ثم حاول مجددًا.",
  not_found: "لم نجد هذا الطلب.",
  sign_in_required: "سجّل الدخول برقم جوالك لإكمال الطلب.",
  sign_in_unavailable: "تسجيل الدخول غير متاح الآن. حاول لاحقًا.",
  code_just_sent: "أرسلنا رمزًا قبل قليل. انتظر دقيقة ثم اطلب رمزًا جديدًا.",
  too_many_codes: "طلبت رموزًا كثيرة. حاول بعد ساعة.",
  sms_failed: "تعذّر إرسال الرسالة. تأكد من الرقم وحاول بعد دقيقة.",
  code_wrong: "الرمز غير صحيح. راجع الرسالة وحاول مجددًا.",
  code_expired: "انتهت صلاحية الرمز. اطلب رمزًا جديدًا.",
  too_many_tries: "محاولات كثيرة بهذا الرمز. اطلب رمزًا جديدًا.",
};

/** An error with an Arabic message that is ready to show. */
export class ApiError extends Error {
  constructor(public code: string) {
    super(messages[code] ?? "حدث خطأ من جهتنا. حاول مرة أخرى.");
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 25_000);
  try {
    response = await fetch(`${BASE}/api/public/${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: abort.signal,
    });
  } catch {
    const offline = new ApiError("offline");
    offline.message = "تعذّر الاتصال. تحقق من الإنترنت وحاول مجددًا.";
    throw offline;
  } finally {
    clearTimeout(timer);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new ApiError(data?.error ?? "server_error");
  return data as T;
}

export const getMenu = () => call<Menu>("menu");
export const getOrder = (token: string) => call<CustomerOrder>(`order/${token}`);
/** Orders placed with the phone number that `session` proves. */
export const getMyOrders = (session: string) => call<{ orders: (CustomerOrder & { token: string })[] }>("my-orders", { session });
export const placeOrder = (order: NewOrder) =>
  call<{ token: string; orderNo: number; paymentUrl: string }>("orders", order);
export const sendCode = (phone: string) => call<{ sent: true }>("sign-in/code", { phone });
export const verifyCode = (phone: string, code: string) => call<{ phone: string; session: string }>("sign-in/verify", { phone, code });
