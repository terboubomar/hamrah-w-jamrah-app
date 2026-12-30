import { createFileRoute } from "@tanstack/react-router";

import { orderInput } from "@/lib/orders";

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { respond } = await import("@/lib/public-api.server");
        const { placeOrder } = await import("@/lib/orders.server");
        return respond(async () =>
          placeOrder(orderInput.parse(await request.json()), new URL(request.url).origin),
        );
      },
    },
  },
});
