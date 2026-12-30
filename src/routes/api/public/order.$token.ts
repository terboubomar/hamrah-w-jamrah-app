import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/public/order/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { respond } = await import("@/lib/public-api.server");
        const { getOrderForCustomer } = await import("@/lib/orders.server");
        return respond(async () => getOrderForCustomer(z.uuid().parse(params.token)));
      },
    },
  },
});
