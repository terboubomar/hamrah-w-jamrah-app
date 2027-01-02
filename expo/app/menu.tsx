import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, type LayoutChangeEvent, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CartBar } from "@/components/cart-bar";
import { FavouriteButton } from "@/components/favourite";
import { Icon } from "@/components/icon";
import { ItemShelf } from "@/components/item-shelf";
import { ActiveOrder } from "@/components/order-cards";
import { BackButton } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { MenuItem } from "@/lib/api";
import { impact } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { branchNotice, recentPicks } from "@/lib/orders";
import { addressText, addToCart, loadMenu, sar, useMenu, useStore, usualNote } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useOrders } from "@/lib/use-orders";

export default function MenuScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const still = useReduceMotion();
  const menu = useMenu();
  const { menuError, cart, branch, service, address, favourites } = useStore();
  const { orders, active: running } = useOrders();
  const notice = menu && branchNotice(menu.settings);
  const saved = favourites.flatMap((id) => menu?.items.find((i) => i.id === id) ?? []);
  const recent = useMemo(() => (menu ? recentPicks(orders, menu) : []), [orders, menu]);
  // A pick without choices has its item's id as its key.
  const picks = recent.filter((p) => !favourites.includes(p.key));
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    await loadMenu();
    setRefreshing(false);
  }, []);

  const sections = (menu?.categories ?? [])
    .map((category) => ({ ...category, items: menu!.items.filter((i) => i.category_id === category.id) }))
    .filter((s) => s.items.length > 0);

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
      <View className="border-b border-border bg-background" style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center px-2" style={{ minHeight: 60 }}>
          <BackButton />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={service === "delivery" ? "تغيير عنوان التوصيل" : `استلام من ${branch.name}، تغيير`}
            onPress={() => (service === "delivery" ? router.push({ pathname: "/address", params: { from: "menu" } }) : router.dismissTo("/"))}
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
        // Saving a favourite adds a shelf at the top; what the customer is reading stays where it is.
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        contentContainerStyle={{ ...readable, flexGrow: 1, padding: 20, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
      >
        {menu?.testMode ? <Notice text="وضع تجريبي: الدفع بالبطاقات التجريبية فقط، ولن يُجهّز أي طلب." /> : null}
        {notice ? <Notice text={notice} /> : null}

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
        {saved.length ? (
          <View className="pb-8">
            <ItemShelf title="مفضلتي" picks={saved.map((item) => ({ key: item.id, item, choiceIds: [], choiceNames: [] }))} />
          </View>
        ) : null}
        {picks.length ? (
          <View className="pb-8">
            <ItemShelf title="اطلب مجددًا" picks={picks} />
          </View>
        ) : null}

        {sections.map((section) => (
          <View key={section.id} className="pb-8" onLayout={(e: LayoutChangeEvent) => (tops.current[section.id] = e.nativeEvent.layout.y)}>
            <Text accessibilityRole="header" variant="title">
              {section.name}
            </Text>
            {section.items.map((item, i) => (
              <ItemCard key={item.id} item={item} line={i > 0} inCart={cart.reduce((n, l) => n + (l.itemId === item.id ? l.quantity : 0), 0)} />
            ))}
          </View>
        ))}
      </ScrollView>

      <CartBar inset={insets.bottom} />
    </View>
  );
}

function Categories({ sections, current, onPick }: { sections: { id: string; name: string; items: MenuItem[] }[]; current: string | null; onPick: (id: string) => void }) {
  const c = useThemeColors();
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
        const photo = item.items.find((i: MenuItem) => i.image_url)?.image_url;
        return (
          <Pressable
            ref={(node) => {
              tabs.current[item.id] = node;
            }}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onPick(item.id)}
            className="min-w-[76px] items-center gap-0.5 px-1 active:opacity-60"
          >
            <View className={`rounded-full border-2 p-0.5 ${on ? "border-primary" : "border-border"}`}>
              <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-muted">
                {photo ? <Image source={photo} style={{ width: 56, height: 56 }} contentFit="cover" transition={150} /> : <Icon name="fork.knife" size={24} color={c.primary} />}
              </View>
            </View>
            <Text className={`text-sm font-bold ${on ? "text-primary" : ""}`}>{item.name}</Text>
          </Pressable>
        );
      }}
    />
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View accessibilityRole="alert" className="mb-5 rounded-control bg-card px-inset py-3">
      <Text className="font-semibold">{text}</Text>
    </View>
  );
}

function ItemCard({ item, inCart, line }: { item: MenuItem; inCart: number; line: boolean }) {
  const router = useRouter();
  const c = useThemeColors();
  const open = () => router.push({ pathname: "/item/[id]", params: { id: item.id } });
  // One tap adds it, unless the customer still has something to choose.
  const quick = item.options.every((o) => o.min === 0);
  return (
    <View className={`flex-row items-stretch py-4 ${line ? "border-t border-border" : ""}`}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.name}، ${sar(item.price)}`} onPress={open} className="flex-1 flex-row gap-4 active:opacity-60">
        <View className="min-h-[96px] flex-1 justify-center gap-0.5">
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
        {item.image_url ? <Image source={item.image_url} style={{ width: 120, height: 120, borderRadius: 18, borderWidth: 1, borderColor: c.border }} contentFit="cover" transition={150} /> : null}
      </Pressable>
      <View pointerEvents="box-none" className={item.image_url ? "absolute end-1 top-5 h-28 justify-between" : "justify-center pe-3"}>
        <FavouriteButton item={item} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${quick ? "أضف" : "اختر"} ${item.name}${inCart ? `، في السلة ${inCart}` : ""}`}
          onPress={() => {
            if (!quick) return open();
            impact();
            addToCart(item, [], 1, usualNote(item));
          }}
          className={`h-11 w-11 items-center justify-center rounded-full active:opacity-70 ${inCart ? "bg-primary" : "border border-border bg-background"}`}
        >
          {inCart ? <Text className="font-bold text-primary-foreground">{inCart}</Text> : <Icon name="plus" size={24} color={c.primary} />}
        </Pressable>
      </View>
    </View>
  );
}
