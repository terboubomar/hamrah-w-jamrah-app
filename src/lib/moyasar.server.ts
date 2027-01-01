// Moyasar hosted payment page. Card details are typed on Moyasar's page and never reach this server.
// MOYASAR_SECRET_KEY lives in Lovable's Secrets: sk_test_... while testing, sk_live_... after approval.

export type Invoice = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  url: string;
  payments?: { id: string; status: string; amount: number }[];
};

// Takes only a secret key, without spaces or quotes pasted around it. A publishable key (pk_...) cannot take payments.
const secretKey = () => process.env["MOYASAR_SECRET_KEY"]?.match(/\bsk_(test|live)_\w+/)?.[0];

export const isTestMode = () => Boolean(secretKey()?.startsWith("sk_test_"));
export const isConfigured = () => Boolean(secretKey());

async function call<T>(path: string, body?: unknown): Promise<T> {
  const key = secretKey();
  if (!key) throw new Error("MOYASAR_SECRET_KEY is missing or is not a secret key");
  const base = process.env["MOYASAR_API_URL"] ?? "https://api.moyasar.com/v1";
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Basic ${btoa(`${key}:`)}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body === undefined ? null : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Moyasar ${path.split("/")[1]} failed: ${response.status}`);
  return (await response.json()) as T;
}

export function createInvoice(input: {
  amount: number;
  description: string;
  origin: string;
  orderId: string;
  token: string;
  byPhone: boolean;
}) {
  const paid = `${input.origin}/api/public/paid?order=${input.token}${input.byPhone ? "&phone=1" : ""}`;
  return call<Invoice>("/invoices", {
    amount: input.amount,
    currency: "SAR",
    description: input.description,
    callback_url: `${input.origin}/api/public/moyasar-callback`,
    success_url: paid,
    back_url: paid,
    expired_at: new Date(Date.now() + 20 * 60_000).toISOString(),
    metadata: { order_id: input.orderId },
  });
}

export const getInvoice = (id: string) => call<Invoice>(`/invoices/${encodeURIComponent(id)}`);

/** Returns the payment that settles this order, or null. Checks the amount and currency too. */
export function settledPayment(invoice: Invoice, total: number): string | null {
  if (invoice.status !== "paid" || invoice.currency !== "SAR" || invoice.amount !== total)
    return null;
  const payment = invoice.payments?.find((p) => p.status === "paid" || p.status === "captured");
  return payment && payment.amount === total ? payment.id : null;
}

/** Refunds in full. Safe to repeat: a payment already refunded counts as done. */
export async function refundInFull(paymentId: string): Promise<boolean> {
  type Payment = { status: string; amount: number; refunded: number };
  const path = `/payments/${encodeURIComponent(paymentId)}`;
  const done = (p: Payment) => p.status === "refunded" && p.refunded >= p.amount;
  if (done(await call<Payment>(path))) return true;
  return done(await call<Payment>(`${path}/refund`, {}));
}
