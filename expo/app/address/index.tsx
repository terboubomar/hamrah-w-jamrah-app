import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "@/components/icon";
import { PinMap } from "@/components/map/pin-map";
import { BackButton, BottomBar } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { distanceKm, type Place } from "@/lib/branches";
import { impact } from "@/lib/haptics";
import { locate } from "@/lib/locate";
import type { PinMapHandle } from "@/lib/pin-map";
import { choosePlace, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Step one of delivery: put the pin on the door. */
export default function PinScreen() {
  const router = useRouter();
  // The screen to return to ("account" or "cart"). Without it, saving the address opens the menu.
  const { from } = useLocalSearchParams<{ from?: string }>();
  const insets = useSafeAreaInsets();
  const c = useThemeColors();
  const { address, branch, place: chosen } = useStore();
  const [place, setPlace] = useState<Place>(chosen ?? address?.place ?? branch);
  // Until the pin has moved it only shows the branch, which is nobody's home.
  const [moved, setMoved] = useState(Boolean(chosen ?? address));
  const [finding, setFinding] = useState(false);
  const [noMap, setNoMap] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const map = useRef<PinMapHandle>(null);
  const touched = useRef(false);

  const onPlace = useCallback((next: Place) => {
    touched.current = true;
    setPlace(next);
    setMoved(true);
    setError(null);
  }, []);

  const onMapError = useCallback(() => setNoMap(true), []);

  const find = useCallback(async (asked: boolean) => {
    setError(null);
    setFinding(true);
    touched.current = false;
    const found = await locate();
    setFinding(false);
    if (typeof found === "string") {
      if (asked) setError(found);
    } else if (asked || !touched.current) map.current?.moveTo(found);
  }, []);

  // A first-time customer starts where they are; a saved address stays where it was.
  useEffect(() => {
    if (!moved) void find(false);
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center border-b border-border bg-background px-2" style={{ paddingTop: insets.top, minHeight: insets.top + 56 }}>
        <BackButton />
        <Text accessibilityRole="header" variant="subtitle" className="flex-1 font-bold">
          أين نوصّل طلبك؟
        </Text>
      </View>
      <View className="flex-1">
        <PinMap key={attempt} ref={map} start={place} onPlace={onPlace} onError={onMapError} />
        {noMap ? (
          <View className="absolute inset-0 items-center justify-center gap-4 bg-background p-6">
            <Text accessibilityRole="alert" className="text-center">
              تعذّر عرض الخريطة. حاول مجددًا أو استخدم موقعك الحالي.
            </Text>
            <Button
              variant="tinted"
              onPress={() => {
                setNoMap(false);
                setAttempt((n) => n + 1);
              }}
            >
              إعادة المحاولة
            </Button>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="استخدم موقعي الحالي"
          disabled={finding}
          onPress={() => void find(true)}
          className="absolute start-4 top-4 min-h-[48px] flex-row items-center gap-2 rounded-full bg-background px-4 active:opacity-70"
        >
          {finding ? <ActivityIndicator size="small" color={c.primary} /> : <Icon name="location.fill" size={20} color={c.primary} />}
          <Text className="font-bold">{finding ? "جارٍ تحديد موقعك" : "موقعي الحالي"}</Text>
        </Pressable>
      </View>
      <BottomBar>
        <View className="gap-3">
          {error ? (
            <Text accessibilityRole="alert" className="font-semibold text-destructive">
              {error}
            </Text>
          ) : (
            <Text>{moved ? `الموقع المحدد يبعد ${distanceKm(place, branch)} عن الفرع.` : "حرّك الخريطة حتى يقف الدبوس على باب منزلك."}</Text>
          )}
          <Button
            className={`min-h-[52px] ${moved ? "" : "opacity-50"}`}
            disabled={!moved}
            onPress={() => {
              impact();
              choosePlace(place);
              router.push({ pathname: "/address/details", params: from ? { from } : {} });
            }}
          >
            تأكيد الموقع
          </Button>
        </View>
      </BottomBar>
    </View>
  );
}
