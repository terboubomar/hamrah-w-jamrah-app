import { createFileRoute } from "@tanstack/react-router";

// Moyasar sends the customer here after the payment page. The app itself shows the real result.
const page = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>حمرة وجمرة</title>
<body style="margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;padding:24px;background:#F6F1ED;color:#3A3A3A;font-family:system-ui,sans-serif">
<h1 style="color:#BE1E2D;font-size:28px">حمرة وجمرة</h1><p style="font-size:18px">أغلق هذه الصفحة للعودة إلى التطبيق ومتابعة طلبك.</p></body></html>`;

export const Route = createFileRoute("/api/public/paid")({
  server: {
    handlers: {
      GET: async () =>
        new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } }),
    },
  },
});
