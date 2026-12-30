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
