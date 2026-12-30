import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, type LayoutChangeEvent, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import { ActiveOrder } from "@/components/order-cards";
import { BackButton } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { MenuItem } from "@/lib/api";
import { impact } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { recentPicks } from "@/lib/orders";
import { addressText, addToCart, cartTotal, loadMenu, sar, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useOrders } from "@/lib/use-orders";

export default function MenuScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const still = useReduceMotion();
  const menu = useMenu();
  const { menuError, cart, branch, service, address } = useStore();
  const { orders, active: running } = useOrders();
  const picks = useMemo(() => (menu ? recentPicks(orders, menu) : []), [orders, menu]);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadMenu();
    setRefreshing(false);
  }, []);

  const sections = (menu?.categories ?? [])
    .map((category) => ({ ...category, items: menu!.items.filter((i) => i.category_id === category.id) }))
    .filter((s) => s.items.length > 0);
  const count = cart.reduce((sum, l) => sum + l.quantity, 0);

  // The category bar follows the scroll; a tap on it scrolls, and the bar waits until that scroll has ended.
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const tops = useRef<Record<string, number>>({});
  const jumping = useRef(0);
  const [active, setActive] = useState<string | null>(null);
  const current = sections.some((s) => s.id === active) ? active : (sections[0]?.id ?? null);

  function follow(y: number, atEnd: boolean) {
    if (Date.now() < jumping.current) return;
    let next = sections[0]?.id;
    for (const s of sections) if ((tops.current[s.id] ?? Infinity) <= y + 24) next = s.id;
    if (atEnd && y > 0) next = sections[sections.length - 1]?.id;
    if (next && next !== current) setActive(next);
  }
  function jump(id: string) {
    jumping.current = Date.now() + (still ? 100 : 700);
    setActive(id);
    list.current?.scrollTo({ y: Math.max(0, (tops.current[id] ?? 0) - 8), animated: !still });
  }

  return (
    <View className="flex-1 bg-background">
      <View className="bg-card" style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center px-2" style={{ minHeight: 60 }}>
          <BackButton />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${service === "delivery" ? "توصيل" : "استلام"} من ${branch.name}، تغيير`}
            onPress={() => router.dismissTo("/service")}
            className="min-h-[48px] flex-1 flex-row items-center gap-3 active:opacity-60"
          >
            <Icon name={service === "delivery" ? "bicycle" : "bag.fill"} size={24} color={c.primary} />
            <View className="flex-1">
              <Text className="font-bold">{service === "delivery" ? "توصيل" : "استلام من الفرع"}</Text>
              <Text variant="caption" numberOfLines={1}>
                {service === "delivery" && address ? addressText(address) : branch.name}
              </Text>
            </View>
            <Text className="px-3 font-bold text-primary">تغيير</Text>
          </Pressable>
        </View>
        {sections.length > 1 ? <Categories sections={sections} current={current} onPick={jump} /> : null}
      </View>

      <ScrollView
        ref={list}
        className="flex-1"
        onScroll={({ nativeEvent: e }) => follow(e.contentOffset.y, e.contentOffset.y + e.layoutMeasurement.height >= e.contentSize.height - 4)}
        scrollEventThrottle={32}
        contentContainerStyle={{ ...readable, flexGrow: 1, padding: 20, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
      >
        {menu?.testMode ? <Notice text="وضع تجريبي: الدفع بالبطاقات التجريبية فقط، ولن يُجهّز أي طلب." /> : null}
        {menu && !menu.settings.is_open ? <Notice text="الفرع لا يستقبل الطلبات الآن. يمكنك تصفح القائمة." /> : null}

        {!menu && !menuError ? (
          <View accessibilityLabel="جارٍ تحميل القائمة" className="gap-3">
            <View className="mb-1 h-7 w-32 rounded-control bg-muted" />
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} className="flex-row overflow-hidden rounded-card bg-card">
                <View className="flex-1 justify-center gap-3 p-inset">
                  <View className="h-4 w-3/5 rounded-full bg-muted" />
                  <View className="h-3 w-4/5 rounded-full bg-muted" />
                </View>
                <View className="h-32 w-32 bg-muted" />
              </View>
            ))}
          </View>
        ) : null}
        {!menu && menuError ? (
          <View className="items-center gap-4 py-16">
            <Text className="text-center">{menuError}</Text>
            <Button onPress={() => void loadMenu()}>إعادة المحاولة</Button>
          </View>
        ) : null}
        {menu && sections.length === 0 ? (
          <View className="items-center gap-1 py-16">
            <Text variant="subtitle">القائمة قيد التجهيز</Text>
            <Text className="text-center text-muted-foreground">ستظهر الأصناف هنا فور إضافتها.</Text>
          </View>
        ) : null}

        {running.length ? (
          <View className="gap-3 pb-6">
            {running.map((order) => (
              <ActiveOrder key={order.token} order={order} />
            ))}
          </View>
        ) : null}
        {picks.length ? (
          <View className="gap-3 pb-8">
            <Text accessibilityRole="header" variant="title">
              اطلب مجددًا
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
              {picks.map(({ key, ...pick }) => (
                <RecentCard key={key} {...pick} inCart={cart.find((l) => l.key === key)?.quantity ?? 0} />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {sections.map((section) => (
          <View key={section.id} className="gap-3 pb-8" onLayout={(e: LayoutChangeEvent) => (tops.current[section.id] = e.nativeEvent.layout.y)}>
            <Text accessibilityRole="header" variant="title">
              {section.name}
            </Text>
            {section.items.map((item) => (
              <ItemCard key={item.id} item={item} inCart={cart.reduce((n, l) => n + (l.itemId === item.id ? l.quantity : 0), 0)} />
            ))}
          </View>
        ))}
      </ScrollView>

      {count > 0 ? (
        <Animated.View
          entering={still ? undefined : FadeInDown.duration(260)}
          exiting={still ? undefined : FadeOutDown.duration(160)}
          style={{ backgroundColor: c.background, paddingHorizontal: 20, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`عرض السلة، ${count} أصناف، ${sar(cartTotal(cart))}`}
            onPress={() => router.push("/cart")}
            className="min-h-[56px] flex-row items-center gap-3 rounded-card bg-primary px-4 active:bg-primary/90"
            style={readable}
          >
            <View className="h-8 min-w-[32px] items-center justify-center rounded-full bg-primary-foreground px-2">
              <Text className="font-bold text-primary">{count}</Text>
            </View>
            <Text className="flex-1 text-lg font-bold text-primary-foreground">عرض السلة</Text>
            <Text className="text-lg font-bold text-primary-foreground">{sar(cartTotal(cart))}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Categories({ sections, current, onPick }: { sections: { id: string; name: string }[]; current: string | null; onPick: (id: string) => void }) {
  const bar = useRef<FlatList>(null);
  const tabs = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const index = sections.findIndex((s) => s.id === current);
  useEffect(() => {
    if (index < 0) return;
    if (Platform.OS === "web") {
      // The browser counts right-to-left offsets differently, so let it bring the tab into view itself.
      const tab = tabs.current[sections[index].id] as unknown as { scrollIntoView?: (o: object) => void } | null;
      tab?.scrollIntoView?.({ inline: "center", block: "nearest", behavior: "smooth" });
    } else bar.current?.scrollToIndex({ index, viewPosition: 0.5 });
    // Follows the current category only; a refreshed menu must not move the bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);
  return (
    <FlatList
      ref={bar}
      horizontal
      data={sections}
      keyExtractor={(s) => s.id}
      extraData={current}
      onScrollToIndexFailed={() => {}}
      initialNumToRender={30}
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 6 }}
      renderItem={({ item }) => {
        const on = item.id === current;
        return (
          <Pressable
            ref={(node) => {
              tabs.current[item.id] = node;
            }}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onPick(item.id)}
            className={`min-h-[44px] justify-center rounded-full px-5 ${on ? "bg-primary" : "active:bg-muted"}`}
          >
            <Text className={`font-bold ${on ? "text-primary-foreground" : ""}`}>{item.name}</Text>
          </Pressable>
        );
      }}
    />
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View accessibilityRole="alert" className="mb-5 rounded-card bg-muted p-inset">
      <Text className="font-semibold">{text}</Text>
    </View>
  );
}

/** Something this customer ordered before, with the same choices, one tap from the cart. */
function RecentCard({ item, choiceIds, choiceNames, inCart }: { item: MenuItem; choiceIds: string[]; choiceNames: string[]; inCart: number }) {
  const c = useThemeColors();
  const price = item.price + item.options.reduce((sum, o) => sum + o.choices.reduce((s, ch) => s + (choiceIds.includes(`${o.id}:${ch.id}`) ? ch.price : 0), 0), 0);
  const details = choiceNames.join("، ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`أضف ${item.name}${details ? `، ${details}` : ""}، ${sar(price)}${inCart ? `، في السلة ${inCart}` : ""}`}
      onPress={() => {
        impact();
        addToCart(item, choiceIds, 1);
      }}
      className="w-40 overflow-hidden rounded-card bg-card active:opacity-80"
    >
      <View>
        {item.image_url ? <Image source={item.image_url} style={{ width: 160, height: 108 }} contentFit="cover" transition={150} /> : <View className="h-14" />}
        <View className={`absolute bottom-2 end-2 h-10 w-10 items-center justify-center rounded-full ${inCart ? "bg-primary" : "bg-muted"}`}>
          {inCart ? <Text className="font-bold text-primary-foreground">{inCart}</Text> : <Icon name="plus" size={22} color={c.primary} />}
        </View>
      </View>
      <View className="flex-1 gap-0.5 p-3">
        <Text className="font-bold" numberOfLines={2}>
          {item.name}
        </Text>
        {details ? (
          <Text variant="caption" numberOfLines={1}>
            {details}
          </Text>
        ) : null}
        <Text className="font-bold text-primary">{sar(price)}</Text>
      </View>
    </Pressable>
  );
}

function ItemCard({ item, inCart }: { item: MenuItem; inCart: number }) {
  const router = useRouter();
  const c = useThemeColors();
  const open = () => router.push({ pathname: "/item/[id]", params: { id: item.id } });
  // One tap adds it, unless the customer still has something to choose.
  const quick = item.options.every((o) => o.min === 0);
  return (
    <View className="flex-row items-stretch overflow-hidden rounded-card bg-card">
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}، ${sar(item.price)}`} onPress={open} className="flex-1 flex-row gap-3 active:bg-muted">
        <View className="min-h-[96px] flex-1 justify-center gap-0.5 p-inset">
          <Text className="text-lg font-bold">{item.name}</Text>
          {item.description ? (
            <Text variant="caption" numberOfLines={2}>
              {item.description}
            </Text>
          ) : null}
          <View className="mt-1 flex-row flex-wrap items-baseline gap-x-3">
            <Text className="font-bold text-primary">{sar(item.price)}</Text>
            {item.calories ? <Text variant="caption">{`${item.calories}\u00A0سعرة`}</Text> : null}
          </View>
        </View>
        {item.image_url ? <Image source={item.image_url} style={{ width: 128, minHeight: 128 }} contentFit="cover" transition={150} /> : null}
      </Pressable>
      <View pointerEvents="box-none" className={item.image_url ? "absolute bottom-2 end-2" : "justify-center pe-3"}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${quick ? "أضف" : "اختر"} ${item.name}${inCart ? `، في السلة ${inCart}` : ""}`}
          onPress={() => {
            if (!quick) return open();
            impact();
            addToCart(item, [], 1);
          }}
          className={`h-11 w-11 items-center justify-center rounded-full active:opacity-70 ${inCart ? "bg-primary" : "bg-muted"}`}
        >
          {inCart ? <Text className="font-bold text-primary-foreground">{inCart}</Text> : <Icon name="plus" size={24} color={c.primary} />}
        </Pressable>
      </View>
    </View>
  );
}
