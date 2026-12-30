import { useLocalSearchParams, useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { BranchHeader } from "@/components/branch-actions";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getOrder, type CustomerOrder } from "@/lib/api";
import { clearCart, sar, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

const finished = (o: CustomerOrder) =>
  o.paymentExpired || o.status === "collected" || (o.status === "rejected" && o.paymentStatus === "refunded");

export default function OrderScreen() {
  const { token, pay } = useLocalSearchParams<{ token: string; pay?: string }>();
  const router = useRouter();
  const { branch } = useStore();
  const c = useThemeColors();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);
  const done = order ? finished(order) : false;
  const paid = order ? order.paymentStatus !== "pending" : false;

  const load = useCallback(async () => {
    try {
      const next = await getOrder(token);
      setOrder(next);
      setError(null);
    } catch (failed) {
      setError((failed as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void load();
    if (done) return;
    const timer = setInterval(() => void load(), 6000);
    return () => clearInterval(timer);
  }, [load, done]);

  const openPayment = useCallback(
    async (url: string) => {
      await openBrowserAsync(url);
      await load();
    },
    [load],
  );

  // Coming from the cart, the payment page opens once by itself.
  const payUrl = order?.paymentUrl;
  useEffect(() => {
    if (pay !== "1" || !payUrl || opened.current) return;
    opened.current = true;
    void openPayment(payUrl);
  }, [pay, payUrl, openPayment]);

  // The cart stays until the payment is confirmed, so a failed payment loses nothing.
  useEffect(() => {
    if (paid && pay === "1") clearCart();
  }, [paid, pay]);

  if (!order)
    return (
      <Screen title="طلبك">
        {error ? (
          <View className="items-center gap-4 py-12">
            <Text className="text-center">{error}</Text>
            <Button onPress={() => void load()}>إعادة المحاولة</Button>
          </View>
        ) : (
          <ActivityIndicator color={c.primary} />
        )}
      </Screen>
    );

  const { title, detail } = describe(order);
  const steps = ["استلمنا طلبك", "قيد التحضير", order.fulfilment === "delivery" ? "مع المندوب" : "جاهز للاستلام"];
  const reached = { new: 0, accepted: 1, ready: 2, collected: 2, rejected: -1 }[order.status];

  return (
    <Screen
      title={`طلب رقم ${order.orderNo}`}
      footer={
        order.paymentUrl ? (
          <Button onPress={() => void openPayment(order.paymentUrl!)}>{`ادفع ${sar(order.total)}`}</Button>
        ) : order.paymentExpired ? (
          <Button onPress={() => router.replace("/cart")}>العودة للسلة</Button>
        ) : undefined
      }
    >
      <View accessibilityLiveRegion="polite" className="gap-1">
        <Text variant="title">{title}</Text>
        {detail ? <Text className="text-muted-foreground">{detail}</Text> : null}
        {error ? <Text className="text-destructive">{error}</Text> : null}
      </View>

      {paid && reached >= 0 ? (
        <View className="gap-4 rounded-card bg-card p-inset">
          {steps.map((step, i) => (
            <View key={step} className="flex-row items-center gap-3" accessibilityLabel={`${step}، ${i <= reached ? "تم" : "لم يتم بعد"}`}>
              <View className={`h-7 w-7 items-center justify-center rounded-full border-2 ${i <= reached ? "border-primary bg-primary" : "border-border"}`}>
                <Text className={`text-sm font-bold ${i <= reached ? "text-primary-foreground" : "text-muted-foreground"}`}>{i < reached || order.status === "collected" ? "✓" : i + 1}</Text>
              </View>
              <Text className={i === reached ? "font-bold" : i < reached ? "" : "text-muted-foreground"}>{step}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {paid ? (
        <View className="rounded-card bg-card p-inset">
          <BranchHeader branch={branch} />
        </View>
      ) : null}

      <View className="gap-3">
        <Text variant="subtitle">تفاصيل الطلب</Text>
        <View className="gap-3 rounded-card bg-card p-inset">
          {order.items.map((line, i) => (
            <View key={i} className="flex-row gap-3">
              <Text className="font-bold text-primary">{`${line.quantity}×`}</Text>
              <View className="flex-1">
                <Text>{line.name}</Text>
                {line.choices.length ? <Text variant="caption">{line.choices.join("، ")}</Text> : null}
              </View>
              <Text>{sar(line.total)}</Text>
            </View>
          ))}
          {order.deliveryFee > 0 ? (
            <View className="flex-row justify-between">
              <Text>رسوم التوصيل</Text>
              <Text>{sar(order.deliveryFee)}</Text>
            </View>
          ) : null}
          <View className="flex-row justify-between border-t border-border pt-3">
            <Text className="font-bold">الإجمالي</Text>
            <Text className="font-bold">{sar(order.total)}</Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}

function describe(o: CustomerOrder): { title: string; detail?: string } {
  if (o.paymentExpired) return { title: "انتهت مهلة الدفع", detail: "لم يُخصم أي مبلغ. أصنافك ما زالت في السلة." };
  if (o.paymentStatus === "pending") return { title: "بانتظار الدفع", detail: "يصل طلبك للفرع بعد إتمام الدفع." };
  switch (o.status) {
    case "new":
      return { title: "وصل طلبك للفرع", detail: "بانتظار تأكيد الفرع." };
    case "accepted":
      return { title: "طلبك قيد التحضير", detail: o.readyMinutes ? `يكون جاهزًا خلال ${o.readyMinutes} دقيقة تقريبًا من قبوله.` : undefined };
    case "ready":
      return o.fulfilment === "delivery"
        ? { title: "طلبك جاهز للتوصيل" }
        : { title: "طلبك جاهز", detail: `أعطِ الكاشير رقم الطلب ${o.orderNo}.` };
    case "collected":
      return { title: "بالعافية!", detail: "شكرًا لطلبك من حمرة وجمرة." };
    case "rejected":
      return {
        title: "اعتذر الفرع عن طلبك",
        detail: `${o.rejectReason ? `السبب: ${o.rejectReason}. ` : ""}${o.paymentStatus === "refunded" ? "أُعيد المبلغ إلى وسيلة الدفع." : "سنعيد المبلغ إلى وسيلة الدفع."}`,
      };
  }
}
