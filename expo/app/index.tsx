import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchHeader } from "@/components/branch-actions";
import { HEADER, Opening, useOpening } from "@/components/brand/opening";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { branches, type Branch } from "@/lib/branches";
import { readable } from "@/lib/layout";
import { chooseBranch, loadMenu, signOut, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function BranchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { menu, lastOrder, session } = useStore();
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
        <ScrollView className="flex-1" contentContainerStyle={{ ...readable, padding: 20, paddingTop: 28, paddingBottom: Math.max(insets.bottom, 20), gap: 20 }}>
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
          {menu?.signIn || session ? (
            <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
              <Icon name="person.circle" size={28} color={c.primary} />
              <Text className="flex-1 font-bold" style={session ? { writingDirection: "ltr", textAlign: "right" } : undefined}>
                {session ? session.phone : "حسابك"}
              </Text>
              <Pressable accessibilityRole="button" onPress={() => (session ? signOut() : router.push("/sign-in"))} className="min-h-[44px] justify-center px-2 active:opacity-50">
                <Text className="font-bold text-primary">{session ? "تسجيل الخروج" : "تسجيل الدخول"}</Text>
              </Pressable>
            </View>
          ) : null}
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
