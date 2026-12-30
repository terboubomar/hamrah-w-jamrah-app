import { Image } from "expo-image";
import { Link, useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Pressable, RefreshControl, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import { Opening, useOpening } from "@/components/brand/opening";
import { BottomBar } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { MenuItem } from "@/lib/api";
import { readable } from "@/lib/layout";
import { cartTotal, loadMenu, sar, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

const MAP = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("حمرة وجمرة القطيف");

export default function MenuScreen() {
  const router = useRouter();
  const c = useThemeColors();
  const { menu, menuError, cart, lastOrder } = useStore();
  const [refreshing, setRefreshing] = useState(false);
  const [opening, setOpening] = useOpening();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const onOpened = useCallback(() => setOpening(false), [setOpening]);

  useEffect(() => {
    void loadMenu();
    // The branch may open, close or change the menu while the app is in the background.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void loadMenu();
    });
    return () => sub.remove();
  }, []);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadMenu();
    setRefreshing(false);
  }, []);

  const count = cart.reduce((sum, l) => sum + l.quantity, 0);
  const sections = (menu?.categories ?? [])
    .map((category) => ({ ...category, items: menu!.items.filter((i) => i.category_id === category.id) }))
    .filter((s) => s.items.length > 0);

  return (
    <View className="flex-1 bg-background">
      <Animated.ScrollView
        style={{ flex: 1 }}
        scrollEnabled={!opening}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
      >
        <Opening opening={opening} onDone={onOpened} scrollY={scrollY} />

        <View style={{ ...readable, padding: 20, paddingTop: 8, gap: 28, flexGrow: 1 }}>
          {menu?.testMode ? <Notice text="وضع تجريبي: الدفع بالبطاقات التجريبية فقط، ولن يُجهّز أي طلب." /> : null}
          {menu && !menu.settings.is_open ? <Notice text="الفرع لا يستقبل الطلبات الآن. يمكنك تصفح القائمة." /> : null}
          {lastOrder ? (
            <Button variant="tinted" onPress={() => router.push({ pathname: "/order/[token]", params: { token: lastOrder } })}>
              متابعة طلبك الأخير
            </Button>
          ) : null}

          {!menu && !menuError ? <ActivityIndicator color={c.primary} style={{ marginTop: 48 }} /> : null}
          {!menu && menuError ? (
            <View className="items-center gap-4 py-12">
              <Text className="text-center">{menuError}</Text>
              <Button onPress={() => void loadMenu()}>إعادة المحاولة</Button>
            </View>
          ) : null}
          {menu && sections.length === 0 ? (
            <View className="items-center gap-1 py-12">
              <Text variant="subtitle">القائمة قيد التجهيز</Text>
              <Text className="text-center text-muted-foreground">ستظهر الأصناف هنا فور إضافتها.</Text>
            </View>
          ) : null}

          {sections.map((section) => (
            <View key={section.id} className="gap-3">
              <Text accessibilityRole="header" variant="title">
                {section.name}
              </Text>
              <View className="overflow-hidden rounded-card bg-card">
                {section.items.map((item, i) => (
                  <ItemRow key={item.id} item={item} first={i === 0} />
                ))}
              </View>
            </View>
          ))}

          <View className="mt-auto gap-1 pt-4">
            <Text className="font-bold">الفرع</Text>
            <Text className="text-muted-foreground">القطيف، حي الزهراء، شارع الحارث التميمي</Text>
            <View className="flex-row">
              <Button variant="ghost" className="px-0" onPress={() => void openBrowserAsync(MAP)}>
                افتح الموقع في الخريطة
              </Button>
            </View>
          </View>
        </View>
      </Animated.ScrollView>

      {count > 0 && !opening ? (
        <BottomBar>
          <Button onPress={() => router.push("/cart")}>{`عرض السلة (${count})  ${sar(cartTotal(cart))}`}</Button>
        </BottomBar>
      ) : null}
    </View>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View accessibilityRole="alert" className="rounded-card bg-muted p-inset">
      <Text className="font-semibold">{text}</Text>
    </View>
  );
}

function ItemRow({ item, first }: { item: MenuItem; first: boolean }) {
  return (
    <Link href={{ pathname: "/item/[id]", params: { id: item.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.name}، ${sar(item.price)}`}
        className={`flex-row items-center gap-4 p-inset active:bg-muted ${first ? "" : "border-t border-border"}`}
      >
        <View className="flex-1 gap-0.5">
          <Text className="text-lg font-bold">{item.name}</Text>
          {item.description ? (
            <Text variant="caption" numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}
          <Text className="font-bold text-primary">{sar(item.price)}</Text>
        </View>
        {item.image_url ? <Image source={item.image_url} style={{ width: 84, height: 84, borderRadius: 12 }} contentFit="cover" /> : null}
      </Pressable>
    </Link>
  );
}
