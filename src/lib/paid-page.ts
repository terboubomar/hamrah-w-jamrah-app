import { formatSar } from "./orders";

export type PaidPageOrder = {
  orderNo: number;
  total: number;
  paymentStatus: string;
  paymentExpired: boolean;
  paymentUrl: string | null;
  fulfilment: "pickup" | "delivery";
};

const SCHEME = "pa197e7434db24ab98761d7f9b2e2dd7f";
const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/** What the customer sees when Moyasar sends them back. Null when the order could not be read. */
export function paidPage(order: PaidPageOrder | null, token = "", byPhone = false): string {
  const paid = Boolean(order && order.paymentStatus !== "pending");
  const waiting = Boolean(order && !paid && !order.paymentExpired);
  const title = paid
    ? order!.paymentStatus === "paid"
      ? "تم الدفع بنجاح"
      : "أُلغي الطلب"
    : waiting
      ? "لم يكتمل الدفع"
      : order
        ? "انتهت مهلة الدفع"
        : "عد إلى التطبيق";
  const detail = paid
    ? order!.paymentStatus === "paid"
      ? byPhone
        ? "وصل طلبك للفرع. احتفظ برقم الطلب."
        : "وصل طلبك للفرع، وتابعه خطوة بخطوة من التطبيق."
      : byPhone
        ? "يُعاد المبلغ إلى وسيلة الدفع."
        : "افتح التطبيق لمتابعة إعادة المبلغ."
    : waiting
      ? "طلبك محفوظ، ويصل للفرع بعد إتمام الدفع. إن دفعت للتو، فستتحدث الصفحة تلقائيًا."
      : order
        ? byPhone
          ? "لم يُخصم أي مبلغ. اتصل بنا لنرسل رابطًا جديدًا."
          : "لم يُخصم أي مبلغ. أعد الطلب من سلتك في التطبيق."
        : "ستجد حالة الدفع وطلبك في التطبيق.";
  // Someone who ordered on the phone may not have the app.
  const back = byPhone
    ? ""
    : `<a class="button${waiting ? " quiet" : ""}" href="${SCHEME}://order/${attribute(token)}?pay=1" onclick="if(window.opener){window.close();return false}">${paid ? "متابعة الطلب" : "العودة إلى التطبيق"}</a>`;
  const mark = paid
    ? '<path d="M15 25.5l6.5 6.5L34 18.5"/>'
    : waiting
      ? '<path d="M24 14v11l7 4"/>'
      : '<path d="M24 14v12M24 33v.5"/>';

  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">
${waiting ? '<meta http-equiv="refresh" content="6">' : ""}<title>${title} | حمرة وجمرة</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap">
<style>
:root{--ground:#fff;--card:#F2F2F7;--ink:#1C1C1E;--soft:#636366;--line:#DCDCE1;--red:#BE1E2D;--link:#BE1E2D;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--ground:#000;--card:#1C1C1E;--ink:#fff;--soft:#AEAEB2;--line:#38383A;--link:#FF8A92}}
*{box-sizing:border-box;margin:0}
body{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 20px;background:var(--ground);color:var(--ink);font:400 17px/1.7 Cairo,system-ui,sans-serif;text-align:center}
main{width:100%;max-width:400px}
.logo{width:72px;height:72px;border-radius:18px;display:block;margin:0 auto 28px}
.mark{width:72px;height:72px;display:block;margin:0 auto 16px;border-radius:50%;background:${paid ? "var(--red)" : "#636366"}}
.mark path{fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:48}
h1{font-size:28px;line-height:1.4;text-wrap:balance}
p{color:var(--soft);margin-top:6px;text-wrap:pretty}
dl{margin:28px 0;background:var(--card);border-radius:20px;padding:20px 24px}
.number dd{font-size:56px;line-height:1.25;font-weight:700}
.row{display:flex;justify-content:space-between;border-top:1px solid var(--line);margin-top:14px;padding-top:14px}
.row+.row{margin-top:10px;border:0;padding:0}
dt{color:var(--soft)}.row dd{font-weight:700}
.button{display:block;border-radius:14px;padding:13px 20px;background:var(--red);color:#fff;font-weight:700;text-decoration:none}
.button+.button{margin-top:10px}.quiet{background:none;color:var(--link)}
.button:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
@media(max-height:700px){body{padding:20px}.logo{width:52px;height:52px;border-radius:13px;margin-bottom:14px}.mark{width:52px;height:52px;margin-bottom:8px}h1{font-size:24px}p{font-size:15px}dl{margin:16px 0;padding:12px 20px}.number dd{font-size:42px}.row{margin-top:8px;padding-top:8px}.row+.row{margin-top:4px}.button{padding:10px 20px}.button+.button{margin-top:4px}}
@media(prefers-reduced-motion:no-preference){.mark path{animation:draw .45s .15s cubic-bezier(.2,.8,.2,1) backwards}@keyframes draw{from{stroke-dashoffset:48}}}
</style></head><body><main>
<img class="logo" src="/icon.png" alt="حمرة وجمرة" width="72" height="72">
<svg class="mark" viewBox="0 0 48 48" aria-hidden="true">${mark}</svg>
<h1>${title}</h1><p>${detail}</p>
${
  order
    ? `<dl><div class="number"><dt>رقم الطلب</dt><dd>${order.orderNo}</dd></div>
<div class="row"><dt>${paid ? "المدفوع" : "المطلوب"}</dt><dd>${formatSar(order.total)} ر.س</dd></div>
<div class="row"><dt>طريقة الاستلام</dt><dd>${order.fulfilment === "delivery" ? "توصيل" : "استلام من الفرع"}</dd></div></dl>`
    : '<div style="height:28px"></div>'
}
${waiting && order!.paymentUrl ? `<a class="button" href="${attribute(order!.paymentUrl)}">أكمل الدفع</a>` : ""}${token ? back : ""}
</main></body></html>`;
}
