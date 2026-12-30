import { useRouter } from "expo-router";
import { type ReactNode, useCallback, useEffect } from "react";
import { AppState, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchStatus } from "@/components/branch-actions";
import { HEADER, Opening, useOpening } from "@/components/brand/opening";
import { DeliveryArt, PickupArt } from "@/components/brand/service-art";
import { CartBar } from "@/components/cart-bar";
import { Icon } from "@/components/icon";
import { ItemShelf } from "@/components/item-shelf";
import { ActiveOrder, Onward, ReorderButton } from "@/components/order-cards";
import { Text } from "@/components/ui/Text";
import { impact } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { isPast, linesOf, OFFERS, sectionPicks } from "@/lib/orders";
import { chooseService, loadMenu, sar, type Service, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useOrders } from "@/lib/use-orders";

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { width } = useWindowDimensions();
  const { menu, menuError, branch, address } = useStore();
  const { orders, active } = useOrders();
  const last = active.length ? undefined : orders.find((o) => isPast(o) && o.seen?.status === "collected");
  const [opening, setOpening] = useOpening();
  const onOpened = useCallback(() => setOpening(false), [setOpening]);

  useEffect(() => {
    void loadMenu();
    // The branch may open, close or change the menu while the app is in the background.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void loadMenu();
    });
    return () => sub.remove();
  }, []);

  const offers = sectionPicks(menu, OFFERS);
  const delivery = menu?.settings.delivery_enabled ?? false;
  const fee = menu?.settings.delivery_fee ?? 0;
  const art = Math.min((width - 52) / 2 - 28, 116);

  function order(service: Service) {
    impact();
    chooseService(service);
    // The saved address is used as it is; the menu and the cart can change it.
    router.push(service === "delivery" && !address ? "/address" : "/menu");
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1" style={{ paddingTop: insets.top + HEADER }}>
        <ScrollView className="flex-1" contentContainerStyle={{ ...readable, padding: 20, paddingTop: 12, gap: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`فرع ${branch.name}، عرض الفروع`}
            onPress={() => router.push("/branches")}
            className="min-h-[64px] flex-row items-center gap-3 rounded-card bg-card px-inset py-2 active:opacity-80"
          >
            <Icon name="mappin.and.ellipse" size={24} color={c.primary} />
            <View className="flex-1">
              <Text className="font-bold">{branch.name}</Text>
              <BranchStatus />
            </View>
            <Onward color={c.mutedForeground} />
          </Pressable>
          {active.map((order) => (
            <ActiveOrder key={order.token} order={order} />
          ))}
          <View className="flex-row gap-3">
            <Tile title="استلام" detail="من الفرع" ground="bg-[#BE1E2D]" art={<PickupArt size={art} />} onPress={() => order("pickup")} />
            <Tile
              title="توصيل"
              detail={!menu ? (menuError ? "تعذّر الاتصال. اضغط للمحاولة مجددًا." : "جارٍ التحميل") : !delivery ? "غير متاح حاليًا" : address ? `إلى ${address.street}` : fee > 0 ? `رسوم ${sar(fee)}` : "إلى عنوانك"}
              ground="bg-[#3A3A3A]"
              art={<DeliveryArt size={art} />}
              disabled={menu ? !delivery : !menuError}
              onPress={() => (menu ? order("delivery") : void loadMenu())}
            />
          </View>
          {offers.length ? <ItemShelf title="عروضنا" picks={offers} wide /> : null}
          {last ? (
            <View className="gap-3 rounded-card bg-card p-5">
              <View className="gap-0.5">
                <Text className="text-lg font-bold">طلبك السابق</Text>
                <Text numberOfLines={2}>{linesOf(last).map((l) => (l.quantity > 1 ? `${l.quantity}× ${l.name}` : l.name)).join("، ")}</Text>
              </View>
              <ReorderButton order={last} />
            </View>
          ) : null}
        </ScrollView>
        <CartBar />
      </View>
      <Opening opening={opening} onDone={onOpened} />
    </View>
  );
}

function Tile(p: { title: string; detail: string; ground: string; art: ReactNode; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.title}، ${p.detail}`}
      disabled={p.disabled}
      onPress={p.onPress}
      className={`min-h-[206px] flex-1 justify-between rounded-hero p-4 active:opacity-90 ${p.ground}`}
    >
      <View>
        <Text className="text-2xl font-bold leading-[38px] text-white">{p.title}</Text>
        <Text className="text-sm text-white" numberOfLines={3}>
          {p.detail}
        </Text>
      </View>
      <View className="self-end" style={{ opacity: p.disabled ? 0.45 : 1 }}>
        {p.art}
      </View>
    </Pressable>
  );
}
