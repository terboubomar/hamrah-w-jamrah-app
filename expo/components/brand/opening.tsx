import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Grill, GRILL_RATIO } from "@/components/brand/grill";
import { Logo, LOGO_RATIO } from "@/components/brand/logo";
import { useReduceMotion } from "@/lib/motion";
import { useThemeColors } from "@/lib/theme";

const ARRIVE = Easing.bezier(0.16, 1, 0.3, 1);
const SETTLE = Easing.bezier(0.65, 0, 0.2, 1);
const HOLD_UNTIL = 1900;
// Radians per second: a hungry spin on the way in, then the slow turn of a real skewer.
const FAST = 9;
const SLOW = 0.55;

const LOGO_SETTLED = 84;
const BODY = 108;
export const HEADER = BODY;

// The opening belongs to launching the app, not to coming back to its first screen.
let opened = false;
const waiting = new Set<() => void>();
/** False while the opening still covers the screen, so the tab bar can wait for it. */
export const useOpened = () =>
  useSyncExternalStore(
    (notify) => {
      waiting.add(notify);
      return () => waiting.delete(notify);
    },
    () => opened,
    () => opened,
  );
export const useOpening = () => useState(!opened);

/**
 * A curtain over the first screen. At launch it covers it: the skewer sweeps in from the right, lights the charcoal as
 * it passes and leaves the logo in its wake. Then the scene draws up into the header, still turning, over the map.
 */
export function Opening({ opening, onDone }: { opening: boolean; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const still = useReduceMotion();
  const animate = opening && !still;

  const arrive = useSharedValue(animate ? 0 : 1);
  const settle = useSharedValue(animate ? 0 : 1);
  const heat = useSharedValue(animate ? 0 : 1);
  const turn = useSharedValue(0);
  const speed = useSharedValue(animate ? FAST : SLOW);
  const waited = useSharedValue(0);

  // Drawn at the opening size and scaled down, so it stays sharp at both ends.
  const grillWidth = Math.min(width * 1.18, 720);
  const grillHeight = grillWidth * GRILL_RATIO;
  const logoWidth = Math.min(width * 0.62, 320);
  const logoHeight = logoWidth * LOGO_RATIO;
  const column = Math.min(width, 640);
  const grillScale = Math.min(width * 0.6, 280) / grillWidth;
  const logoScale = LOGO_SETTLED / logoWidth;
  const middle = insets.top + BODY / 2;
  const settledHeight = insets.top + BODY;

  const finish = useCallback(() => {
    opened = true;
    for (const notify of waiting) notify();
    onDone();
  }, [onDone]);

  const settleNow = useCallback(
    (delay: number) => {
      settle.value = withDelay(
        delay,
        withTiming(1, { duration: 650, easing: SETTLE }, (done) => {
          "worklet";
          if (done) scheduleOnRN(finish);
        }),
      );
    },
    [finish, settle],
  );

  useEffect(() => {
    if (!opening) return;
    if (still) {
      for (const v of [arrive, settle, heat]) {
        cancelAnimation(v);
        v.value = 1;
      }
      finish();
      return;
    }
    arrive.value = withTiming(1, { duration: 1150, easing: ARRIVE });
    heat.value = withDelay(150, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }));
    speed.value = withTiming(SLOW, { duration: 1900, easing: Easing.out(Easing.cubic) });
    settleNow(HOLD_UNTIL);
    // Runs once per launch, and again only if Reduce Motion is switched on halfway.
  }, [opening, still, arrive, heat, settle, speed, finish, settleNow]);

  const frame = useFrameCallback(({ timeSincePreviousFrame }) => {
    waited.value += Math.min(timeSincePreviousFrame ?? 16, 64);
    // Once settled the turn is slow: 30 redraws a second look the same and spare the battery.
    if (settle.value === 1 && waited.value < 32) return;
    turn.value += (speed.value * waited.value) / 1000;
    waited.value = 0;
  }, false);
  // Turn only while someone can see it.
  useFocusEffect(
    useCallback(() => {
      frame.setActive(!still);
      const sub = AppState.addEventListener("change", (s) => frame.setActive(s === "active" && !still));
      return () => {
        sub.remove();
        frame.setActive(false);
      };
    }, [frame, still]),
  );

  const box = useAnimatedStyle(() => ({ height: interpolate(settle.value, [0, 1], [height, settledHeight]) }));
  const grillStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (1 - arrive.value) * (width / 2 + grillWidth / 2) - settle.value * (column / 2 - grillWidth * grillScale * 0.36) },
      { translateY: interpolate(settle.value, [0, 1], [height * 0.68, middle]) - grillHeight / 2 },
      { scale: interpolate(settle.value, [0, 1], [1, grillScale]) },
    ],
  }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(settle.value, [0, 1], [height * 0.31, middle]) - logoHeight / 2 },
      { translateX: settle.value * (column / 2 - 20 - LOGO_SETTLED / 2) },
      { scale: interpolate(settle.value, [0, 1], [1, logoScale]) },
    ],
  }));
  // The logo is uncovered right to left, the way it is read.
  const wipe = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - Math.min(1, arrive.value * 1.04)) * logoWidth }] }));
  const unwipe = useAnimatedStyle(() => ({ transform: [{ translateX: -(1 - Math.min(1, arrive.value * 1.04)) * logoWidth }] }));

  return (
    <Animated.View style={[styles.box, { backgroundColor: c.background }, box]}>
      <View style={styles.layer} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Animated.View style={[{ width: grillWidth, height: grillHeight }, grillStyle]}>
          <Grill width={grillWidth} turn={turn} heat={heat} />
        </Animated.View>
      </View>
      <View style={styles.layer} pointerEvents="none">
        <Animated.View
          accessible
          accessibilityRole="header"
          accessibilityLabel="حمرة وجمرة، شاورما الفحم"
          style={[{ width: logoWidth, height: logoHeight }, logoStyle]}
        >
          <Animated.View style={[styles.clip, wipe]}>
            <Animated.View style={unwipe}>
              <Logo width={logoWidth} />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </View>
      {opening ? (
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="تخطي الافتتاحية" onPress={() => settle.value === 0 && settleNow(0)} />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
  layer: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center" },
  clip: { overflow: "hidden" },
});
