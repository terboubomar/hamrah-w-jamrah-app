import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseAdmin } from "@/integrations/supabase/client.server";

import { isSmsReady, sendSms } from "./onesignal.server";
import { OrderError } from "./orders";

// The generated types know this table only after Lovable applies database/schema.sql.
const db = supabaseAdmin as unknown as SupabaseClient;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_LIFE = 10 * MINUTE;
const SESSION_LIFE = 180 * DAY;
const MAX_ATTEMPTS = 5;
const PER_PHONE_AN_HOUR = 5;
// Stops someone from running up the SMS bill with many numbers.
const ALL_PHONES_AN_HOUR = 300;

type CodeRow = {
  id: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  used_at: string | null;
  created_at: string;
};

export const isSignInReady = isSmsReady;

/** Signs text with a key that never leaves the server. Each use has its own prefix. */
async function sign(text: string) {
  const secret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  const bytes = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), algorithm, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function rows<T>(result: { data: unknown; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []) as T[];
}

async function recentCodes(phone: string) {
  const since = new Date(Date.now() - 60 * MINUTE).toISOString();
  const found = rows<CodeRow>(
    await db.from("phone_codes").select("*").eq("phone", phone).gte("created_at", since),
  );
  return found.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function sendCode(phone: string) {
  if (!isSignInReady()) throw new OrderError("sign_in_unavailable", 503);
  const mine = await recentCodes(phone);
  if (mine[0] && Date.now() - Date.parse(mine[0].created_at) < MINUTE)
    throw new OrderError("code_just_sent", 429);
  if (mine.length >= PER_PHONE_AN_HOUR) throw new OrderError("too_many_codes", 429);
  const since = new Date(Date.now() - 60 * MINUTE).toISOString();
  const all = rows(
    await db.from("phone_codes").select("id").gte("created_at", since).limit(ALL_PHONES_AN_HOUR),
  );
  if (all.length >= ALL_PHONES_AN_HOUR) {
    console.error("sign-in codes reached the hourly limit");
    throw new OrderError("too_many_codes", 429);
  }

  // Phone numbers are not kept longer than the limits above need them.
  const old = new Date(Date.now() - DAY).toISOString();
  rows(await db.from("phone_codes").delete().lt("created_at", old).select("id"));

  const random = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  const code = String(random % 1_000_000).padStart(6, "0");
  rows(
    await db
      .from("phone_codes")
      .insert({
        phone,
        code_hash: await sign(`code:${phone}:${code}`),
        expires_at: new Date(Date.now() + CODE_LIFE).toISOString(),
      })
      .select("id"),
  );
  try {
    // Under 70 characters, so Arabic still fits in one SMS.
    await sendSms(phone, `رمز الدخول إلى حمرة وجمرة: ${code}\nلا تشاركه مع أحد.`);
  } catch (error) {
    console.error(error);
    throw new OrderError("sms_failed", 502);
  }
  return { sent: true };
}

export async function verifyCode(phone: string, code: string) {
  if (!isSignInReady()) throw new OrderError("sign_in_unavailable", 503);
  // Only the newest code works.
  const [row] = await recentCodes(phone);
  if (!row || row.used_at || Date.parse(row.expires_at) < Date.now())
    throw new OrderError("code_expired", 400);
  if (row.attempts >= MAX_ATTEMPTS) throw new OrderError("too_many_tries", 429);
  // The try is counted before the code is compared, and only one request can claim each try.
  const claimed = rows(
    await db
      .from("phone_codes")
      .update({ attempts: row.attempts + 1 })
      .eq("id", row.id)
      .eq("attempts", row.attempts)
      .select("id"),
  );
  if (!claimed.length || (await sign(`code:${phone}:${code}`)) !== row.code_hash)
    throw new OrderError("code_wrong", 400);
  rows(
    await db
      .from("phone_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("id", row.id)
      .select("id"),
  );
  const claims = `${phone}.${Date.now() + SESSION_LIFE}`;
  return { phone, session: `${claims}.${await sign(`session:${claims}`)}` };
}

/** The phone number a session proves, or null. */
export async function sessionPhone(session: string | undefined) {
  const [phone, expires, signature] = (session ?? "").split(".");
  if (!phone || !expires || !signature || !(Number(expires) > Date.now())) return null;
  return (await sign(`session:${phone}.${expires}`)) === signature ? phone : null;
}
