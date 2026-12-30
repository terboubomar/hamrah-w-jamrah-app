import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const input = z.object({ session: z.string().max(300) });

export const Route = createFileRoute("/api/public/my-orders")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      // POST, so the session never appears in an address or a log.
      POST: async ({ request }) => {
        const { readJson, respond } = await import("@/lib/public-api.server");
        const { getOrdersForSession } = await import("@/lib/orders.server");
        return respond(async () =>
          getOrdersForSession(input.parse(await readJson(request)).session),
        );
      },
    },
  },
});
