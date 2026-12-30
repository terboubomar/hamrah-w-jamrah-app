import { createFileRoute } from "@tanstack/react-router";

import { signInPhone } from "@/lib/orders";

export const Route = createFileRoute("/api/public/sign-in/code")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { respond } = await import("@/lib/public-api.server");
        const { sendCode } = await import("@/lib/sign-in.server");
        return respond(async () => {
          const input = signInPhone.parse(await request.json());
          return sendCode(input.phone);
        });
      },
    },
  },
});
