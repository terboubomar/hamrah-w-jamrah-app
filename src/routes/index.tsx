import { createFileRoute } from "@tanstack/react-router";

import { Cashier } from "@/components/cashier";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "كاشير حمرة وجمرة" },
      { name: "description", content: "شاشة استقبال طلبات تطبيق حمرة وجمرة في الفرع" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Cashier,
});
