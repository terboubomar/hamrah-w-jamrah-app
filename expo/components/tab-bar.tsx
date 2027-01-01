import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { SFSymbol } from "expo-symbols";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useOpened } from "@/components/brand/opening";
import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { isActive } from "@/lib/orders";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

const tabs: Record<string, { label: string; icon: SFSymbol; on: SFSymbol }> = {
  index: { label: "اطلب", icon: "fork.knife", on: "fork.knife" },
  orders: { label: "طلباتي", icon: "bag", on: "bag.fill" },
  account: { label: "حسابي", icon: "person", on: "person.fill" },
};

export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  // Only the first tab has the opening; a link straight to another tab never plays it.
  const opened = useOpened() || state.index !== 0;
  const running = useStore().orders.some(isActive);
  return (
    // Until the opening ends the bar only holds its place, in the same colour as the scene above it.
    <View
      accessibilityRole="tablist"
      pointerEvents={opened ? "auto" : "none"}
      accessibilityElementsHidden={!opened}
      importantForAccessibility={opened ? "auto" : "no-hide-descendants"}
      className={`flex-row border-t ${opened ? "border-border bg-background" : "border-background bg-background"}`}
      style={{ paddingBottom: Math.max(insets.bottom, 6) }}
    >
      {state.routes.map((route, i) => {
        const tab = tabs[route.name];
        if (!tab) return null;
        const on = state.index === i;
        const dot = route.name === "orders" && running;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={dot ? `${tab.label}، لديك طلب جارٍ` : tab.label}
            onPress={() => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (on || event.defaultPrevented) return;
              tick();
              navigateToTab(route.key);
            }}
            className="min-h-[56px] flex-1 items-center justify-center gap-0.5 pt-1.5 active:opacity-60"
            style={{ opacity: opened ? undefined : 0 }}
          >
            <View>
              <Icon name={on ? tab.on : tab.icon} size={25} color={on ? c.primary : c.mutedForeground} />
              {dot ? <View className="absolute -end-1 -top-0.5 h-3 w-3 rounded-full border-2 border-background bg-primary" /> : null}
            </View>
            <Text className={`text-xs ${on ? "font-bold text-primary" : "text-muted-foreground"}`}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
