// Sends SMS codes and app notifications through OneSignal. This is the only server file that knows the provider.
// ONESIGNAL_APP_ID and ONESIGNAL_API_KEY live in Lovable's Secrets and turn on app notifications.
// Adding ONESIGNAL_SMS_FROM, the approved sender name, also turns on sign-in by SMS
// and lets the server text payment links to phone-order customers.

export const isPushReady = () =>
  Boolean(process.env["ONESIGNAL_APP_ID"] && process.env["ONESIGNAL_API_KEY"]);
export const isSmsReady = () => isPushReady() && Boolean(process.env["ONESIGNAL_SMS_FROM"]);

async function send(channel: "sms" | "push", message: object, timeout: number) {
  const base = process.env["ONESIGNAL_API_URL"] ?? "https://api.onesignal.com";
  const response = await fetch(`${base}/notifications?c=${channel}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${process.env["ONESIGNAL_API_KEY"]}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      app_id: process.env["ONESIGNAL_APP_ID"],
      target_channel: channel,
      ...message,
    }),
    signal: AbortSignal.timeout(timeout),
  });
  const result = (await response.json().catch(() => null)) as { id?: string } | null;
  // OneSignal answers 200 with an empty id when it reached nobody. Its errors can hold the number, so only the status is kept.
  return { status: response.status, sent: response.ok && Boolean(result?.id) };
}

// "en" is OneSignal's required default text, whatever its language.
const inArabic = (text: string) => ({ en: text, ar: text });

/** `phone` looks like 05xxxxxxxx. Throws when OneSignal did not accept the message. */
export async function sendSms(phone: string, text: string) {
  const { status, sent } = await send(
    "sms",
    {
      include_phone_numbers: [`+966${phone.slice(1)}`],
      contents: inArabic(text),
      sms_from: process.env["ONESIGNAL_SMS_FROM"],
    },
    15_000,
  );
  if (!sent) throw new Error(`OneSignal refused the SMS: ${status}`);
}

/** Notifies every phone signed in as `externalId`. Reaching nobody is normal: notifications are optional. */
export async function sendPush(
  externalId: string,
  message: { title: string; body: string; data: Record<string, string> },
) {
  const { status } = await send(
    "push",
    {
      include_aliases: { external_id: [externalId] },
      headings: inArabic(message.title),
      contents: inArabic(message.body),
      data: message.data,
      // An order update is useless hours later.
      ttl: 3600,
    },
    5_000,
  );
  if (status >= 400) throw new Error(`OneSignal refused the notification: ${status}`);
}
