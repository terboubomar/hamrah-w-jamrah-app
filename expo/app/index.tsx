import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchHeader } from "@/components/branch-actions";
import { Opening, useOpening } from "@/components/brand/opening";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { branches, type Branch } from "@/lib/branches";
import { readable } from "@/lib/layout";
import { chooseBranch, loadMenu, useStore } from "@/lib/store";

export default function BranchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { menu, lastOrder } = useStore();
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

  const closed = menu ? !menu.settings.is_open : false;

  function pick(branch: Branch) {
    chooseBranch(branch);
    router.push("/service");
  }

  return (
    <View className="flex-1 bg-background">
      <Animated.ScrollView
        style={{ flex: 1 }}
        scrollEnabled={!opening}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <Opening opening={opening} onDone={onOpened} scrollY={scrollY} />
        <View className="flex-1 bg-card" style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
          <View style={{ ...readable, flexGrow: 1, padding: 20, paddingTop: 24, paddingBottom: Math.max(insets.bottom, 20), gap: 20 }}>
            <Text accessibilityRole="header" variant="title">
              من أي فرع تطلب؟
            </Text>
            {branches.map((branch, i) => (
              <View key={branch.id} className={i ? "border-t border-border pt-5" : ""}>
                <BranchHeader branch={branch}>
                  {menu ? (
                    <View className="flex-row items-center gap-2">
                      <View className={`h-2.5 w-2.5 rounded-full ${menu.settings.is_open ? "bg-[#2E8B57]" : "bg-muted-foreground"}`} />
                      <Text className="text-sm">{menu.settings.is_open ? "يستقبل الطلبات الآن" : "لا يستقبل الطلبات الآن"}</Text>
                    </View>
                  ) : null}
                  <Button className="min-h-[52px]" accessibilityLabel={`${closed ? "تصفح قائمة" : "اطلب من"} فرع ${branch.name}`} onPress={() => pick(branch)}>
                    {closed ? "تصفح القائمة" : "اطلب من هذا الفرع"}
                  </Button>
                </BranchHeader>
              </View>
            ))}
            {lastOrder ? (
              <Button variant="ghost" onPress={() => router.push({ pathname: "/order/[token]", params: { token: lastOrder } })}>
                متابعة طلبك الأخير
              </Button>
            ) : null}
          </View>
        </View>
      </Animated.ScrollView>
    </View>
  );
}
