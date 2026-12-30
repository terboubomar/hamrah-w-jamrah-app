import { Image } from "expo-image";
import { memo, type Ref, useCallback, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { type LayoutChangeEvent, Platform, Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cancelAnimation, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { scheduleOnRN } from "react-native-worklets";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import type { Place } from "@/lib/branches";
import { useThemeColors } from "@/lib/theme";

// Google only reports a dropped pin with a paid key, so this map draws OpenStreetMap tiles itself.
// It needs no native module and works the same on iPhone, Android and web.
const TILE = 256;
const MIN = 11;
const MAX = 19;
const NEAR = 17;

const toWorld = ({ lat, lng }: Place, zoom: number) => {
  const size = TILE * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
};
const toPlace = (x: number, y: number, zoom: number): Place => {
  const size = TILE * 2 ** zoom;
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI, lng: (x / size) * 360 - 180 };
};

export type PinMapHandle = { moveTo: (place: Place) => void };

/** A map that moves under a pin fixed in its middle. `onPlace` gets the pin's place each time the map comes to rest. */
export function PinMap({ start, onPlace, ref }: { start: Place; onPlace: (place: Place) => void; ref?: Ref<PinMapHandle> }) {
  const c = useThemeColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Every zoom or jump starts a fresh layer here; dragging only slides the layer.
  const [anchor, setAnchor] = useState({ place: start, zoom: NEAR, id: 0 });
  const [here, setHere] = useState(start);
  const lift = useSharedValue(0);

  const rest = useCallback(
    (place: Place) => {
      setHere(place);
      onPlace(place);
    },
    [onPlace],
  );
  const go = useCallback(
    (place: Place, zoom: number) => {
      setAnchor((a) => ({ place, zoom: Math.min(MAX, Math.max(MIN, zoom)), id: a.id + 1 }));
      rest(place);
    },
    [rest],
  );
  useImperativeHandle(ref, () => ({ moveTo: (place) => go(place, NEAR) }), [go]);

  const pin = useAnimatedStyle(() => ({ transform: [{ translateY: -28 - lift.value * 10 }] }));
  const shadow = useAnimatedStyle(() => ({ opacity: 0.35 - lift.value * 0.15, transform: [{ scale: 1 + lift.value * 0.6 }] }));

  return (
    <View
      style={[styles.fill, { backgroundColor: "#E9E5DC", overflow: "hidden" }]}
      accessibilityLabel="خريطة لتحديد موقع التوصيل"
      onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {size.width > 0 ? <Tiles key={anchor.id} {...anchor} size={size} lift={lift} onRest={rest} onZoom={go} /> : null}
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={[{ position: "absolute", width: 14, height: 6, borderRadius: 7, backgroundColor: "#000" }, shadow]} />
        <Animated.View style={pin}>
          <Svg width={44} height={56} viewBox="0 0 44 56">
            <Path d="M22 55C20 47 3 37 3 21A19 19 0 0 1 41 21C41 37 24 47 22 55Z" fill="#BE1E2D" stroke="#fff" strokeWidth={2.5} />
            <Circle cx={22} cy={21} r={7} fill="#fff" />
          </Svg>
        </Animated.View>
      </View>
      <View className="absolute bottom-10 end-4 overflow-hidden rounded-control bg-card">
        <Zoom icon="plus" label="تكبير الخريطة" onPress={() => go(here, anchor.zoom + 1)} color={c.foreground} />
        <View className="h-px bg-border" />
        <Zoom icon="minus" label="تصغير الخريطة" onPress={() => go(here, anchor.zoom - 1)} color={c.foreground} />
      </View>
      <View className="absolute bottom-0 start-0 bg-white/80 px-2" pointerEvents="none">
        <Text style={{ fontSize: 11, lineHeight: 18, color: "#3A3A3A" }}>© OpenStreetMap contributors</Text>
      </View>
    </View>
  );
}

function Zoom({ icon, label, color, onPress }: { icon: "plus" | "minus"; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="h-11 w-11 items-center justify-center active:bg-muted">
      <Icon name={icon} size={22} color={color} />
    </Pressable>
  );
}

type TilesProps = {
  place: Place;
  zoom: number;
  size: { width: number; height: number };
  lift: { value: number };
  onRest: (place: Place) => void;
  onZoom: (place: Place, zoom: number) => void;
};
function Tiles({ place, zoom, size, lift, onRest, onZoom }: TilesProps) {
  const origin = useMemo(() => toWorld(place, zoom), [place, zoom]);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const from = useSharedValue({ x: 0, y: 0 });
  const scale = useSharedValue(1);
  // Where the layer is, in steps of half a tile: enough to know which tiles to draw.
  const [step, setStep] = useState({ x: 0, y: 0 });
  const update = useCallback((sx: number, sy: number) => setStep({ x: sx, y: sy }), []);
  useAnimatedReaction(
    () => ({ sx: Math.round(x.value / 128), sy: Math.round(y.value / 128) }),
    (now, before) => {
      if (before && (now.sx !== before.sx || now.sy !== before.sy)) scheduleOnRN(update, now.sx, now.sy);
    },
  );

  const settle = useCallback((ox: number, oy: number) => onRest(toPlace(origin.x - ox, origin.y - oy, zoom)), [onRest, origin, zoom]);
  const rezoom = useCallback(
    (ox: number, oy: number, by: number) => onZoom(toPlace(origin.x - ox, origin.y - oy, zoom), zoom + by),
    [onZoom, origin, zoom],
  );
  useEffect(() => {
    lift.value = withTiming(0, { duration: 120 });
  }, [lift]);

  const gesture = useMemo(() => {
    const down = () => {
      "worklet";
      lift.value = withTiming(0, { duration: 160 });
      scheduleOnRN(settle, x.value, y.value);
    };
    const pan = Gesture.Pan()
      .onBegin(() => {
        cancelAnimation(x);
        cancelAnimation(y);
      })
      .onStart(() => {
        from.value = { x: x.value, y: y.value };
        lift.value = withTiming(1, { duration: 120 });
      })
      .onUpdate((e) => {
        x.value = from.value.x + e.translationX;
        y.value = from.value.y + e.translationY;
      })
      .onEnd((e) => {
        // Both axes slow down on the same curve, so the faster one stops last and reports where the pin is.
        const sideways = Math.abs(e.velocityX) > Math.abs(e.velocityY);
        x.value = withDecay({ velocity: e.velocityX, deceleration: 0.992 }, sideways ? down : undefined);
        y.value = withDecay({ velocity: e.velocityY, deceleration: 0.992 }, sideways ? undefined : down);
      });
    const pinch = Gesture.Pinch()
      .onUpdate((e) => {
        scale.value = e.scale;
      })
      .onEnd((e) => {
        const by = Math.round(Math.log2(e.scale));
        if (by === 0) scale.value = withTiming(1, { duration: 150 });
        else scheduleOnRN(rezoom, x.value, y.value, by);
      });
    // A tap brings that spot under the pin.
    const tap = Gesture.Tap().onEnd((e, ok) => {
      if (!ok) return;
      x.value = withTiming(x.value + size.width / 2 - e.x, { duration: 260 });
      y.value = withTiming(y.value + size.height / 2 - e.y, { duration: 260 }, down);
    });
    return Gesture.Simultaneous(pinch, Gesture.Exclusive(pan, tap));
  }, [from, lift, rezoom, scale, settle, size, x, y]);

  const layer = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }, { translateX: x.value }, { translateY: y.value }] }));

  const middle = { x: origin.x - step.x * 128, y: origin.y - step.y * 128 };
  const tiles: { key: string; tx: number; ty: number }[] = [];
  const reach = { x: size.width / 2 + 128, y: size.height / 2 + 128 };
  for (let tx = Math.floor((middle.x - reach.x) / TILE); tx <= Math.floor((middle.x + reach.x) / TILE); tx++)
    for (let ty = Math.floor((middle.y - reach.y) / TILE); ty <= Math.floor((middle.y + reach.y) / TILE); ty++)
      tiles.push({ key: `${tx}/${ty}`, tx, ty });

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.fill} collapsable={false}>
        {/* Tiles are placed from the middle with transforms, which right-to-left layout does not mirror. */}
        <Animated.View style={[styles.center, layer]} pointerEvents="none">
          {tiles.map((t) => (
            <Tile key={t.key} zoom={zoom} tx={t.tx} ty={t.ty} dx={t.tx * TILE + TILE / 2 - origin.x} dy={t.ty * TILE + TILE / 2 - origin.y} />
          ))}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

// Browsers name themselves; the phone apps have to, or OpenStreetMap may turn them away.
const headers = Platform.OS === "web" ? undefined : { "User-Agent": "RestaurantOrderingApp/1.0" };

const Tile = memo(function Tile({ zoom, tx, ty, dx, dy }: { zoom: number; tx: number; ty: number; dx: number; dy: number }) {
  return (
    <Image
      source={{ uri: `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`, headers }}
      cachePolicy="disk"
      style={{ position: "absolute", width: TILE + 0.5, height: TILE + 0.5, transform: [{ translateX: dx }, { translateY: dy }] }}
    />
  );
});

const styles = StyleSheet.create({
  fill: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  center: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center" },
});
