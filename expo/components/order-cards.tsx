import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { success } from "@/lib/haptics";
import { clock, day, describe, linesOf, reached, type SavedOrder } from "@/lib/orders";
import { reorder, sar, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Points left, the way an Arabic reader moves on. */
export function Onward({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** The order on its way, in one tappable card: what is happening now and how far along it is. */
export function ActiveOrder({ order }: { order: SavedOrder }) {
  const router = useRouter();
  const c = useThemeColors();
  if (!order.seen) return null;
  const { title, detail } = describe(order.seen);
  const at = reached(order.seen);
  const unpaid = order.seen.paymentStatus === "pending";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`طلب رقم ${order.seen.orderNo}، ${title}. ${detail ?? ""} ${unpaid ? "أكمل الدفع" : "تابع الطلب"}`}
      onPress={() => router.push({ pathname: "/order/[token]", params: { token: order.token } })}
      className="gap-3 rounded-card bg-card p-inset active:opacity-80"
    >
      <View className="flex-row items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-full bg-primary">
          <Icon name={unpaid ? "creditcard.fill" : at === 2 ? "bag.fill" : "flame.fill"} size={24} color={c.primaryForeground} />
        </View>
        <View className="flex-1">
          <Text className="text-lg font-bold">{title}</Text>
          <Text variant="caption">{detail}</Text>
        </View>
        <Onward color={c.mutedForeground} />
      </View>
      {unpaid ? (
        <Text className="font-bold text-primary">{`أكمل الدفع، ${sar(order.seen.total)}`}</Text>
      ) : (
        <View className="flex-row gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <View key={i} className={`h-1.5 flex-1 rounded-full ${i <= at ? "bg-primary" : "bg-muted"}`} />
          ))}
        </View>
      )}
    </Pressable>
  );
}

/** Puts a past order back in the cart and opens it. What the branch no longer sells is named in the cart. */
export function ReorderButton({ order, variant = "tinted" }: { order: SavedOrder; variant?: "default" | "tinted" }) {
  const router = useRouter();
  const { address } = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function again() {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const { added, missing } = await reorder(order);
      if (!added) return setProblem("أصناف هذا الطلب غير متوفرة الآن.");
      success();
      if (order.seen?.fulfilment === "delivery" && !address) router.push("/address");
      else router.push({ pathname: "/cart", params: missing.length ? { missing: missing.join("، ") } : {} });
    } catch (failed) {
      setProblem((failed as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="gap-2">
      {problem ? (
        <Text accessibilityRole="alert" className="font-semibold text-destructive">
          {problem}
        </Text>
      ) : null}
      <Button variant={variant} className="min-h-[48px]" disabled={busy} accessibilityLabel={`أعد طلب رقم ${order.seen?.orderNo ?? ""}`} onPress={() => void again()}>
        أعد الطلب
      </Button>
    </View>
  );
}

/** One order in the history. */
export function PastOrder({ order }: { order: SavedOrder }) {
  const router = useRouter();
  const c = useThemeColors();
  if (!order.seen) return null;
  const { seen } = order;
  const refused = seen.status === "rejected";
  const items = linesOf(order).map((l) => (l.quantity > 1 ? `${l.quantity}× ${l.name}` : l.name)).join("، ");
  return (
    <View className="gap-3 rounded-card bg-card p-inset">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`طلب رقم ${seen.orderNo}، ${day(order.placedAt)}، ${items}، ${sar(seen.total)}، عرض التفاصيل`}
        onPress={() => router.push({ pathname: "/order/[token]", params: { token: order.token } })}
        className="flex-row items-center gap-3 active:opacity-60"
      >
        <View className="flex-1 gap-0.5">
          <Text className="font-bold" numberOfLines={2}>
            {items}
          </Text>
          <Text variant="caption">{`${day(order.placedAt)} ${clock(order.placedAt)}، رقم ${seen.orderNo}`}</Text>
          {refused ? (
            <Text className="text-sm font-bold text-destructive">{seen.paymentStatus === "refunded" && !seen.payAtPickup ? "اعتذر الفرع وأُعيد المبلغ" : "اعتذر الفرع عن الطلب"}</Text>
          ) : null}
        </View>
        <Text className="font-bold">{sar(seen.total)}</Text>
        <Onward color={c.mutedForeground} />
      </Pressable>
      <ReorderButton order={order} />
    </View>
  );
}
