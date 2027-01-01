import { useLocalSearchParams, useRouter } from "expo-router";
import { dismissBrowser, openBrowserAsync } from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Linking, Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { BranchHeader } from "@/components/branch-actions";
import { OrderGrill } from "@/components/brand/order-scene";
import { DeliveryArt, PickupArt } from "@/components/brand/service-art";
import { Icon } from "@/components/icon";
import { ReorderButton } from "@/components/order-cards";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { getOrder, type CustomerOrder } from "@/lib/api";
import { clock, day, describe, isFinished, reached, readyAt, steps } from "@/lib/orders";
import { useOrderUpdates } from "@/lib/push";
import { clearCart, sar, sawOrder, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

const Check = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export default function OrderScreen() {
  const { token, pay } = useLocalSearchParams<{ token: string; pay?: string }>();
  const router = useRouter();
  const { branch, orders } = useStore();
  const saved = orders.find((o) => o.token === token);
  const c = useThemeColors();
  const [order, setOrder] = useState<CustomerOrder | null>(saved?.seen ?? null);
  const [error, setError] = useState<string | null>(null);
  const opened = useRef(false);
  const done = order ? isFinished(order) : false;
  const paid = order ? order.paymentStatus !== "pending" : false;

  const updates = useOrderUpdates(done ? null : order?.pushId);

  const load = useCallback(async () => {
    try {
      const next = await getOrder(token);
      setOrder(next);
      sawOrder(token, next);
      setError(null);
    } catch (failed) {
      setError((failed as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void load();
    if (done) return;
    const timer = setInterval(() => void load(), 6000);
    // Timers sleep while the phone is locked: refresh at once when the customer comes back.
    const back = AppState.addEventListener("change", (state) => state === "active" && void load());
    return () => {
      clearInterval(timer);
      back.remove();
    };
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

  // An iPhone keeps the payment page on top. It shows the order number, then steps aside for the tracking.
  useEffect(() => {
    if (!paid || !opened.current || Platform.OS !== "ios") return;
    const timer = setTimeout(() => void dismissBrowser().catch(() => {}), 3500);
    return () => clearTimeout(timer);
  }, [paid]);

  // Once paid, the cart behind this screen is empty: back goes home instead.
  const placed = paid && pay === "1";
  useEffect(() => {
    if (!placed) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      router.dismissTo("/");
      return true;
    });
    return () => sub.remove();
  }, [placed, router]);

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
  const delivery = order.fulfilment === "delivery";
  const at = reached(order);
  const due = readyAt(order);
  const toCar = Boolean(saved?.toCar) && (at === 1 || at === 2);
  const over = order.status === "collected" || order.status === "rejected";

  return (
    <Screen
      title={`طلب رقم ${order.orderNo}`}
      onBack={placed ? () => router.dismissTo("/") : undefined}
      footer={
        order.paymentUrl ? (
          <Button className="min-h-[52px]" onPress={() => void openPayment(order.paymentUrl!)}>{`ادفع ${sar(order.total)}`}</Button>
        ) : order.paymentExpired ? (
          <Button className="min-h-[52px]" onPress={() => router.replace("/cart")}>
            العودة للسلة
          </Button>
        ) : toCar ? (
          <Button className="min-h-[52px]" accessibilityLabel={`وصلت، اتصل بالفرع ${branch.phone}`} onPress={() => void Linking.openURL(`tel:${branch.phone}`)}>
            وصلت، اتصل بالفرع
          </Button>
        ) : over && saved ? (
          <ReorderButton order={saved} variant="default" />
        ) : undefined
      }
    >
      {at >= 2 ? (
        <View className={`flex-row items-center overflow-hidden rounded-hero p-6 ${delivery ? "bg-[#3A3A3A]" : "bg-[#BE1E2D]"}`}>
          <View accessibilityLiveRegion="polite" className="flex-1 gap-1">
            <Text className="text-3xl font-bold leading-[44px] text-white">{title}</Text>
            {/* At the counter the number is all the cashier needs, so it is the biggest thing here. */}
            {at === 2 && !delivery ? (
              <>
                <Text className="text-white">{toCar ? "اتصل عند وصولك واذكر رقم الطلب" : "أعطِ الكاشير رقم الطلب"}</Text>
                <Text className="self-start text-5xl font-bold leading-[68px] text-white">{order.orderNo}</Text>
              </>
            ) : detail ? (
              <Text className="text-white">{detail}</Text>
            ) : null}
          </View>
          {delivery ? <DeliveryArt size={124} /> : <PickupArt size={116} />}
        </View>
      ) : (
        <View className="gap-3">
          {at >= 0 ? <OrderGrill cooking={at === 1} /> : null}
          <View accessibilityLiveRegion="polite" className="gap-1">
            <Text className="text-3xl font-bold leading-[44px]">{title}</Text>
            {due ? (
              <View accessible accessibilityLabel={detail}>
                <Text className="text-muted-foreground">يجهز تقريبًا الساعة</Text>
                <Text className="self-start text-5xl font-bold leading-[68px] text-primary">{clock(due)}</Text>
              </View>
            ) : detail ? (
              <Text className={at === 1 ? "text-lg" : ""}>{detail}</Text>
            ) : null}
          </View>
        </View>
      )}
      {at === 0 || at === 1 ? (
        <View className="flex-row items-center justify-between gap-3 rounded-card bg-card p-inset">
          <View accessible accessibilityLabel={`رقم الطلب ${order.orderNo}`}>
            <Text variant="caption">رقم الطلب</Text>
            <Text className="text-4xl font-bold leading-[52px]">{order.orderNo}</Text>
          </View>
          <View accessible className="flex-row items-center gap-3">
            <View>
              <Text className="font-bold">تم الدفع</Text>
              <Text variant="caption">{sar(order.total)}</Text>
            </View>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-primary">
              <Check size={22} color={c.primaryForeground} />
            </View>
          </View>
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="font-semibold text-destructive">
          {error}
        </Text>
      ) : null}

      {at >= 0 ? (
        <View className="rounded-card bg-card p-inset">
          {steps(order).map(({ key, label }, i, all) => {
            const done = i < at || order.status === "collected";
            const time = order.times?.[key];
            return (
              <View key={key} className="flex-row gap-3" accessibilityLabel={`${label}، ${i <= at ? (done ? "تم" : "الآن") : "لم يتم بعد"}${time ? `، ${clock(time)}` : ""}`} accessible>
                <View className="items-center">
                  <View className={`h-7 w-7 items-center justify-center rounded-full border-2 ${i <= at ? "border-primary bg-primary" : "border-border"}`}>
                    {done ? (
                      <Check size={16} color={c.primaryForeground} />
                    ) : i === at ? (
                      <View className="h-2.5 w-2.5 rounded-full bg-primary-foreground" />
                    ) : null}
                  </View>
                  {i < all.length - 1 ? <View className={`w-0.5 flex-1 ${i < at ? "bg-primary" : "bg-border"}`} style={{ minHeight: 18 }} /> : null}
                </View>
                <Text className={`flex-1 ${i === at ? "font-bold" : i < at ? "" : "text-muted-foreground"}`}>{label}</Text>
                {time ? <Text variant="caption">{clock(time)}</Text> : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {done || order.status === "rejected" ? null : updates.ask ? (
        <View className="gap-3 rounded-card bg-card p-inset">
          <View className="flex-row items-center gap-3">
            <Icon name="bell.fill" size={24} color={c.primary} />
            <Text className="flex-1">{`نرسل لك تنبيهًا عندما يبدأ التحضير وعندما ${delivery ? "يستلم المندوب طلبك" : "يجهز طلبك"}.`}</Text>
          </View>
          <Button variant="tinted" onPress={() => void updates.ask?.()}>
            فعّل التنبيهات
          </Button>
        </View>
      ) : updates.on ? (
        <Text variant="caption">ستصلك تنبيهات طلبك، ويمكنك إغلاق التطبيق.</Text>
      ) : null}

      {delivery && saved?.address ? (
        <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
          <Icon name="mappin.and.ellipse" size={24} color={c.primary} />
          <View className="flex-1">
            <Text className="font-bold">التوصيل إلى</Text>
            <Text variant="caption">{saved.address}</Text>
          </View>
        </View>
      ) : null}

      {paid ? (
        <View className="gap-3">
          <Text variant="subtitle">{delivery || over ? "تحتاج مساعدة؟" : "الاستلام من"}</Text>
          <View className="rounded-card bg-card p-5">
            <BranchHeader branch={branch} />
          </View>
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
                {line.note ? <Text variant="caption">{`ملاحظة: ${line.note}`}</Text> : null}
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
          {paid && order.times?.new ? (
            <Text variant="caption">
              {`${order.payAtPickup ? (order.status === "collected" ? "دُفع في الفرع" : order.status === "rejected" ? "أُلغي دون دفع" : "الدفع عند الاستلام") : order.paymentStatus === "refunded" ? "دُفع وأُعيد المبلغ" : "مدفوع"}، ${day(Date.parse(order.times.new))} ${clock(order.times.new)}`}
            </Text>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}
