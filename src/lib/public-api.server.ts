import { ZodError } from "zod";

import { OrderError } from "./orders";

// The mobile app calls these routes from other origins and sends no cookies, so any origin is fine.
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
};

export const preflight = () => new Response(null, { status: 204, headers });

// The largest real order is a few thousand characters.
const LARGEST_BODY = 50_000;

export async function readJson(request: Request): Promise<unknown> {
  const tooLarge = () => new OrderError("invalid_input", 413);
  if (Number(request.headers.get("content-length")) > LARGEST_BODY) throw tooLarge();
  const text = await request.text();
  if (text.length > LARGEST_BODY) throw tooLarge();
  return JSON.parse(text);
}

const QUARTER_HOUR = 15 * 60_000;
const seen = new Map<string, { count: number; until: number }>();

/**
 * Refuses a connection that repeats one request too often. Phones on one mobile network can share an address, so keep limits generous.
 * shortcut: counted in each server's own memory, so a large attack from many places gets through; use Cloudflare's rate limiting if that happens.
 */
export function limit(request: Request, name: string, most: number) {
  const address = request.headers.get("cf-connecting-ip");
  if (!address) return;
  const now = Date.now();
  if (seen.size > 5_000) seen.clear();
  const key = `${name} ${address}`;
  const last = seen.get(key);
  const entry = last && last.until > now ? last : { count: 0, until: now + QUARTER_HOUR };
  entry.count++;
  seen.set(key, entry);
  if (entry.count > most) throw new OrderError("too_many_attempts", 429);
}

/** Runs a public route and turns errors into short codes the app can translate. */
export async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await run(), { headers });
  } catch (error) {
    if (error instanceof OrderError)
      return Response.json({ error: error.code }, { status: error.httpStatus, headers });
    if (error instanceof ZodError || error instanceof SyntaxError)
      return Response.json({ error: "invalid_input" }, { status: 400, headers });
    console.error(error);
    return Response.json({ error: "server_error" }, { status: 500, headers });
  }
}
