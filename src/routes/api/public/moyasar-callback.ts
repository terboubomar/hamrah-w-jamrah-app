import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

// Moyasar posts here when an invoice is paid. Only the id is read: the real state is fetched from Moyasar.
export const Route = createFileRoute("/api/public/moyasar-callback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { readJson, respond } = await import("@/lib/public-api.server");
        const { confirmByInvoice } = await import("@/lib/orders.server");
        return respond(async () => {
          const { id } = z
            .object({ id: z.string().min(1).max(100) })
            .parse(await readJson(request));
          await confirmByInvoice(id);
          return { ok: true };
        });
      },
    },
  },
});
