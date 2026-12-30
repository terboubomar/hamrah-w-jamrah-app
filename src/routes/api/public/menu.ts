import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/menu")({
  server: {
    handlers: {
      GET: async () => {
        const { respond } = await import("@/lib/public-api.server");
        const { loadMenu } = await import("@/lib/orders.server");
        return respond(loadMenu);
      },
    },
  },
});
