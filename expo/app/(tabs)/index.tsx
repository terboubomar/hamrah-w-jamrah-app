import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchHeader } from "@/components/branch-actions";
import { HEADER, Opening, useOpening } from "@/components/brand/opening";
import { CartBar } from "@/components/cart-bar";
import { ItemShelf } from "@/components/item-shelf";
import { ActiveOrder, ReorderButton } from "@/components/order-cards";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { branches, type Branch } from "@/lib/branches";
import { readable } from "@/lib/layout";
import { isPast, linesOf, OFFERS, sectionPicks } from "@/lib/orders";
import { chooseBranch, loadMenu, useStore } from "@/lib/store";
import { useOrders } from "@/lib/use-orders";

export default function BranchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { menu } = useStore();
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
  const closed = menu ? !menu.settings.is_open : false;

  function pick(branch: Branch) {
    chooseBranch(branch);
    router.push("/service");
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1" style={{ paddingTop: insets.top + HEADER }}>
        <ScrollView className="flex-1" contentContainerStyle={{ ...readable, padding: 20, paddingTop: 28, paddingBottom: 20, gap: 20 }}>
          {active.map((order) => (
            <ActiveOrder key={order.token} order={order} />
          ))}
          <Text accessibilityRole="header" variant="title">
            من أي فرع تطلب؟
          </Text>
          {branches.map((branch) => (
            <View key={branch.id} className="rounded-card bg-card p-5">
              <BranchHeader
                branch={branch}
                status={
                  menu ? (
                    <View className="mt-1 flex-row items-center gap-2">
                      <View className={`h-2.5 w-2.5 rounded-full ${closed ? "bg-muted-foreground" : "bg-[#2E8B57]"}`} />
                      <Text className="text-sm">{closed ? "لا يستقبل الطلبات الآن" : "يستقبل الطلبات الآن"}</Text>
                    </View>
                  ) : null
                }
              >
                <Button className="min-h-[52px]" accessibilityLabel={`${closed ? "تصفح قائمة" : "اطلب من"} فرع ${branch.name}`} onPress={() => pick(branch)}>
                  {closed ? "تصفح القائمة" : "اطلب من هذا الفرع"}
                </Button>
              </BranchHeader>
            </View>
          ))}
          {last ? (
            <View className="gap-3 rounded-card bg-card p-5">
              <View className="gap-0.5">
                <Text className="text-lg font-bold">طلبك السابق</Text>
                <Text numberOfLines={2}>{linesOf(last).map((l) => (l.quantity > 1 ? `${l.quantity}× ${l.name}` : l.name)).join("، ")}</Text>
              </View>
              <ReorderButton order={last} />
            </View>
          ) : null}
          {offers.length ? <ItemShelf title="عروضنا" picks={offers} wide /> : null}
        </ScrollView>
        <CartBar />
      </View>
      <Opening opening={opening} onDone={onOpened} />
    </View>
  );
}
