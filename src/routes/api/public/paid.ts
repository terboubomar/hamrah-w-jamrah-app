import { createFileRoute } from "@tanstack/react-router";

import { paidPage } from "@/lib/paid-page";

// Moyasar sends the customer here after the payment page. The result is read from Moyasar, never from this address.
export const Route = createFileRoute("/api/public/paid")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Moyasar adds its own words to the address, so only the token's exact shape is taken.
        const token = /[?&]order=([0-9a-f-]{36})/.exec(request.url)?.[1];
        const { getOrderForCustomer } = await import("@/lib/orders.server");
        const order = token
          ? await getOrderForCustomer(token).catch((error: unknown) => {
              console.error("payment page could not read the order", error);
              return null;
            })
          : null;
        return new Response(paidPage(order, token, /[?&]phone=1/.test(request.url)), {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "referrer-policy": "no-referrer",
          },
        });
      },
    },
  },
});
