// Sends SMS through OneSignal. This is the only file that knows the provider.
// ONESIGNAL_APP_ID and ONESIGNAL_API_KEY live in Lovable's Secrets, with ONESIGNAL_SMS_FROM when there is
// more than one sender name.

export const isSmsReady = () =>
  Boolean(process.env["ONESIGNAL_APP_ID"] && process.env["ONESIGNAL_API_KEY"]);

/** `phone` looks like 05xxxxxxxx. Throws when OneSignal did not accept the message. */
export async function sendSms(phone: string, text: string) {
  const base = process.env["ONESIGNAL_API_URL"] ?? "https://api.onesignal.com";
  const from = process.env["ONESIGNAL_SMS_FROM"];
  const response = await fetch(`${base}/notifications?c=sms`, {
    method: "POST",
    headers: {
      Authorization: `Key ${process.env["ONESIGNAL_API_KEY"]}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      app_id: process.env["ONESIGNAL_APP_ID"],
      target_channel: "sms",
      include_phone_numbers: [`+966${phone.slice(1)}`],
      // "en" is OneSignal's required default text, whatever its language.
      contents: { en: text, ar: text },
      ...(from ? { sms_from: from } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const result = (await response.json().catch(() => null)) as { id?: string } | null;
  // OneSignal answers 200 with an empty id when it sent nothing. Its errors can hold the number, so only the status is logged.
  if (!response.ok || !result?.id) throw new Error(`OneSignal refused the SMS: ${response.status}`);
}
