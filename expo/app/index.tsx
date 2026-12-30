import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchHeader } from "@/components/branch-actions";
import { HEADER, Opening, useOpening } from "@/components/brand/opening";
import { GoogleMap } from "@/components/map";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { branches, type Branch } from "@/lib/branches";
import { readable } from "@/lib/layout";
import { chooseBranch, loadMenu, useStore } from "@/lib/store";

export default function BranchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { menu, lastOrder, branch: shown } = useStore();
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

  const closed = menu ? !menu.settings.is_open : false;

  function pick(branch: Branch) {
    chooseBranch(branch);
    router.push("/service");
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-1" style={{ paddingTop: insets.top + HEADER }}>
        <View className="flex-1 bg-muted">
          <GoogleMap place={shown} title={`موقع فرع ${shown.name}`} />
        </View>
        {/* The sheet overlaps nothing on the map, so Google's own labels stay readable. */}
        <ScrollView className="bg-card" style={{ flexGrow: 0, maxHeight: "68%" }} contentContainerStyle={{ ...readable, padding: 20, paddingBottom: Math.max(insets.bottom, 20), gap: 18 }}>
          <Text accessibilityRole="header" variant="title">
            من أي فرع تطلب؟
          </Text>
          {branches.map((branch, i) => (
            <View key={branch.id} className={i ? "border-t border-border pt-5" : ""}>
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
          {lastOrder ? (
            <Button variant="ghost" onPress={() => router.push({ pathname: "/order/[token]", params: { token: lastOrder } })}>
              متابعة طلبك الأخير
            </Button>
          ) : null}
        </ScrollView>
      </View>
      <Opening opening={opening} onDone={onOpened} />
    </View>
  );
}
