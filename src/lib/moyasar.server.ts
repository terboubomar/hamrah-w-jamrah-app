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
  if (!response.ok) throw new Error(`Moyasar ${path.split(/[/?]/)[1]} failed: ${response.status}`);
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

// Reading only, for the reconciliation. Fields and addresses as in docs.moyasar.com/api/payments/03-list-payments
// and docs.moyasar.com/api/settlements. Card numbers, names and addresses of the payer are dropped here.

type Page<K extends string, T> = Record<K, T[]> & { meta: { next_page: number | null } };
type RawPayment = {
  id: string;
  status: string;
  amount: number;
  currency: string;
  fee: number | null;
  refunded: number | null;
  refunded_at: string | null;
  invoice_id: string | null;
  created_at: string;
  metadata: Record<string, string> | null;
  source: { type?: string; company?: string } | null;
};
const range = (from: string, to: string, page: number) =>
  new URLSearchParams({ "created[gt]": from, "created[lt]": to, page: String(page) });

export async function listPayments(from: string, to: string, page: number) {
  const found = await call<Page<"payments", RawPayment>>(`/payments?${range(from, to, page)}`);
  return {
    next: found.meta.next_page,
    payments: found.payments.map((p) => ({
      id: p.id,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      fee: p.fee,
      refunded: p.refunded ?? 0,
      refunded_at: p.refunded_at,
      invoice_id: p.invoice_id,
      order_ref: p.metadata?.["order_id"] ?? null,
      method: p.source?.company ?? p.source?.type ?? null,
      created_at: p.created_at,
    })),
  };
}

export type SettlementRow = {
  id: string;
  amount: number;
  fee: number | null;
  currency: string;
  settlement_count: number;
  created_at: string;
};
/** Null when this account or key may not read settlements. */
export async function listSettlements(from: string, to: string, page: number) {
  try {
    const found = await call<Page<"settlements", SettlementRow>>(
      `/settlements?${range(from, to, page)}`,
    );
    return { next: found.meta.next_page, settlements: found.settlements };
  } catch (error) {
    if (/ failed: (401|403|404)$/.test(String(error))) return null;
    throw error;
  }
}

type RawLine = {
  payment_id: string | null;
  type: string;
  payment_amount: number | null;
  amount: number;
  fee: number | null;
};
export async function settlementLines(id: string) {
  const lines: (RawLine & { line: number })[] = [];
  // 40 lines a page. 50 pages is a settlement of 2,000 payments.
  for (let page: number | null = 1; page && page <= 50;) {
    const found: Page<"lines", RawLine> = await call(
      `/settlements/${encodeURIComponent(id)}/lines?page=${page}`,
    );
    for (const { payment_id, type, payment_amount, amount, fee } of found.lines)
      lines.push({ line: lines.length + 1, payment_id, type, payment_amount, amount, fee });
    page = found.meta.next_page;
  }
  return lines;
}
