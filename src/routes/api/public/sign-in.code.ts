import { createFileRoute } from "@tanstack/react-router";

import { signInPhone } from "@/lib/orders";

export const Route = createFileRoute("/api/public/sign-in/code")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { limit, readJson, respond } = await import("@/lib/public-api.server");
        const { sendCode } = await import("@/lib/sign-in.server");
        return respond(async () => {
          limit(request, "code", 10);
          const input = signInPhone.parse(await readJson(request));
          return sendCode(input.phone);
        });
      },
    },
  },
});
