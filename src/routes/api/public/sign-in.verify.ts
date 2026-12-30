import { createFileRoute } from "@tanstack/react-router";

import { signInCode } from "@/lib/orders";

export const Route = createFileRoute("/api/public/sign-in/verify")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { limit, readJson, respond } = await import("@/lib/public-api.server");
        const { verifyCode } = await import("@/lib/sign-in.server");
        return respond(async () => {
          limit(request, "verify", 30);
          const input = signInCode.parse(await readJson(request));
          return verifyCode(input.phone, input.code);
        });
      },
    },
  },
});
