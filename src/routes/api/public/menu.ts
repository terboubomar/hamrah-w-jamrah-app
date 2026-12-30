import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/menu")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { respond } = await import("@/lib/public-api.server");
        const { loadMenu } = await import("@/lib/orders.server");
        const response = await respond(loadMenu);
        response.headers.set("x-your-address", request.headers.get("cf-connecting-ip") ?? "none");
        return response;
      },
    },
  },
});
