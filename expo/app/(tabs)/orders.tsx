import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PickupArt } from "@/components/brand/service-art";
import { ActiveOrder, PastOrder } from "@/components/order-cards";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { isPast } from "@/lib/orders";
import { refreshOrders } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useOrders } from "@/lib/use-orders";

export default function OrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { orders, active, loaded } = useOrders();
  const [refreshing, setRefreshing] = useState(false);
  const past = orders.filter(isPast);
  // Known to the phone, but the branch has not answered about them yet.
  const waiting = orders.some((o) => !o.seen);

  async function refresh() {
    setRefreshing(true);
    await refreshOrders();
    setRefreshing(false);
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ ...readable, flexGrow: 1, padding: 20, paddingTop: insets.top + 20, gap: 28 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={c.primary} />}
    >
      <Text accessibilityRole="header" className="text-3xl font-bold leading-[44px]">
        طلباتي
      </Text>
      {active.length ? (
        <View accessibilityLiveRegion="polite" className="gap-3">
          <Text accessibilityRole="header" variant="subtitle">
            الآن
          </Text>
          {active.map((order) => (
            <ActiveOrder key={order.token} order={order} />
          ))}
        </View>
      ) : null}
      {past.length ? (
        <View className="gap-3">
          <Text accessibilityRole="header" variant="subtitle">
            الطلبات السابقة
          </Text>
          {past.map((order) => (
            <PastOrder key={order.token} order={order} />
          ))}
        </View>
      ) : null}
      {active.length || past.length ? null : !loaded || refreshing ? (
        <ActivityIndicator color={c.primary} />
      ) : waiting ? (
        <View className="items-center gap-4 py-12">
          <Text className="text-center">تعذّر تحميل طلباتك. تحقق من الإنترنت وحاول مجددًا.</Text>
          <Button onPress={() => void refresh()}>إعادة المحاولة</Button>
        </View>
      ) : (
        <View className="flex-1 items-center justify-center gap-5 pb-12">
          <View className="h-44 w-44 items-center justify-center rounded-full bg-[#BE1E2D]">
            <PickupArt size={120} />
          </View>
          <View className="items-center gap-1">
            <Text variant="title">لا طلبات بعد</Text>
            <Text className="text-center text-muted-foreground">بعد أول طلب تتابعه من هنا، وتعيده بضغطة واحدة.</Text>
          </View>
          <Button className="min-h-[52px] px-8" onPress={() => router.navigate("/")}>
            اطلب الآن
          </Button>
        </View>
      )}
    </ScrollView>
  );
}
