import { createFileRoute } from "@tanstack/react-router";

import { orderInput } from "@/lib/orders";

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { limit, readJson, respond } = await import("@/lib/public-api.server");
        const { placeOrder } = await import("@/lib/orders.server");
        return respond(async () => {
          limit(request, "order", 30);
          return placeOrder(orderInput.parse(await readJson(request)), new URL(request.url).origin);
        });
      },
    },
  },
});
