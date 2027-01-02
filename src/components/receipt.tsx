import { createPortal } from "react-dom";

import logo from "@/assets/logo.svg";
import type { FullOrder } from "@/components/order-page";
import { payName, riyadh, splitCar, typeName } from "@/lib/admin";
import { paymentLabel } from "@/lib/operations";
import { formatSar, isOwed } from "@/lib/orders";

export type Paper = "customer" | "kitchen";

/**
 * What comes out of the printer, for 80 mm paper. It is always in the page but only visible on paper,
 * so the browser's own print command prints the open order too. See the print rules in styles.css.
 */
export function Receipt({ order, paper }: { order: FullOrder; paper: Paper }) {
  const { toCar, note } = splitCar(order.note);
  const kitchen = paper === "kitchen";
  const row = "flex justify-between gap-3";
  return createPortal(
    <div data-receipt={paper} dir="rtl" aria-hidden="true" className="hidden print:block">
      {kitchen ? (
        <p className="text-center text-base font-bold">تذكرة المطبخ</p>
      ) : (
        <img src={logo} alt="" className="mx-auto mb-1 w-20" />
      )}
      <p className="text-center text-3xl font-bold tabular-nums">{order.order_no}</p>
      <p className="text-center text-lg font-bold">{typeName(order)}</p>
      <p className="text-center tabular-nums">
        {riyadh(order.paid_at ?? order.created_at, {
          day: "numeric",
          month: "long",
          hour: "numeric",
          minute: "2-digit",
        })}
      </p>
      {!kitchen && (
        <p className="mt-1 text-center">
          {order.customer_name} <span dir="ltr">{order.customer_phone}</span>
        </p>
      )}
      {toCar && <p className="mt-1 text-center font-bold">{toCar}</p>}
      <ul className="my-2 border-y border-dashed border-black py-1">
        {order.items.map((line, i) => (
          <li key={i} className={`break-inside-avoid py-1.5 ${kitchen ? "text-lg" : ""}`}>
            <p className={`${row} font-bold`}>
              <span>
                {line.quantity}× {line.name}
              </span>
              {!kitchen && <span className="shrink-0 tabular-nums">{formatSar(line.total)}</span>}
            </p>
            {line.choices.map((choice) => (
              <p key={choice} className="ps-5">
                - {choice}
              </p>
            ))}
            {line.note && <p className="ps-5 font-bold">ملاحظة: {line.note}</p>}
          </li>
        ))}
      </ul>
      {note && <p className="mb-2 whitespace-pre-line font-bold">ملاحظة: {note}</p>}
      {!kitchen && (
        <div className="space-y-0.5">
          {order.delivery_fee > 0 && (
            <>
              <p className={row}>
                <span>مجموع الأصناف</span>
                <span className="tabular-nums">{formatSar(order.subtotal)}</span>
              </p>
              <p className={row}>
                <span>رسوم التوصيل</span>
                <span className="tabular-nums">{formatSar(order.delivery_fee)}</span>
              </p>
            </>
          )}
          <p className={`${row} text-lg font-bold`}>
            <span>الإجمالي</span>
            <span className="tabular-nums">{formatSar(order.total)} ر.س</span>
          </p>
          <p className={row}>
            <span>الدفع</span>
            <span>
              {isOwed(order)
                ? "لم يُدفع، عند الاستلام"
                : `${paymentLabel(order)} (${payName(order)})`}
            </span>
          </p>
          <p className="pt-2 text-center">ملخص طلب، وليس فاتورة ضريبية</p>
        </div>
      )}
    </div>,
    document.body,
  );
}
