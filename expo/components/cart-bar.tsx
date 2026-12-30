import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";

import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { useReduceMotion } from "@/lib/motion";
import { cartTotal, sar, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** The way to the cart, shown while it holds something. `inset` is the phone's own bottom edge, where nothing else covers it. */
export function CartBar({ inset = 0 }: { inset?: number }) {
  const router = useRouter();
  const c = useThemeColors();
  const still = useReduceMotion();
  const { cart } = useStore();
  const count = cart.reduce((sum, l) => sum + l.quantity, 0);
  if (!count) return null;
  return (
    <Animated.View
      entering={still ? undefined : FadeInDown.duration(260)}
      exiting={still ? undefined : FadeOutDown.duration(160)}
      style={{ backgroundColor: c.background, paddingHorizontal: 20, paddingTop: 8, paddingBottom: Math.max(inset, 12) }}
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
  );
}
