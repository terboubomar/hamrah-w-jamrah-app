import { createFileRoute } from "@tanstack/react-router";

import { signInCode } from "@/lib/orders";

export const Route = createFileRoute("/api/public/sign-in/verify")({
  server: {
    handlers: {
      OPTIONS: async () => (await import("@/lib/public-api.server")).preflight(),
      POST: async ({ request }) => {
        const { respond } = await import("@/lib/public-api.server");
        const { verifyCode } = await import("@/lib/sign-in.server");
        return respond(async () => {
          const input = signInCode.parse(await request.json());
          return verifyCode(input.phone, input.code);
        });
      },
    },
  },
});
