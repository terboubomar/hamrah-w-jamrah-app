import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState, useWindowDimensions, View } from "react-native";
import { Easing, useFrameCallback, useSharedValue, withTiming } from "react-native-reanimated";

import { Grill, GRILL_RATIO } from "@/components/brand/grill";
import { useReduceMotion } from "@/lib/motion";

/** The skewer over the charcoal: cold while the order waits, lit and turning once the branch is cooking it. */
export function OrderGrill({ cooking }: { cooking: boolean }) {
  const { width: window } = useWindowDimensions();
  const still = useReduceMotion();
  const width = Math.min(window - 72, 380);
  const turn = useSharedValue(0);
  const heat = useSharedValue(cooking ? 1 : 0.12);
  const waited = useSharedValue(0);

  useEffect(() => {
    const to = cooking ? 1 : 0.12;
    heat.value = still ? to : withTiming(to, { duration: 1200, easing: Easing.out(Easing.quad) });
  }, [cooking, still, heat]);

  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    waited.value += Math.min(timeSincePreviousFrame ?? 16, 64);
    // The turn is slow: 30 redraws a second look the same and spare the battery.
    if (waited.value < 32) return;
    turn.value += (0.55 * waited.value) / 1000;
    waited.value = 0;
  }, false);
  // Turn only while someone can see it.
  useFocusEffect(
    useCallback(() => {
      const on = cooking && !still;
      frame.setActive(on);
      const sub = AppState.addEventListener("change", (s) => frame.setActive(s === "active" && on));
      return () => {
        sub.remove();
        frame.setActive(false);
      };
    }, [frame, cooking, still]),
  );

  return (
    <View className="items-center" style={{ height: width * GRILL_RATIO }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Grill width={width} turn={turn} heat={heat} />
    </View>
  );
}
