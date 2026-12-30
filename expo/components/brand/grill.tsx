import { useMemo } from "react";
import Animated, { type SharedValue, useAnimatedProps, useDerivedValue } from "react-native-reanimated";
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { COAL_GROUPS, coals, skewerAt, type SkewerPaths } from "@/lib/skewer";
import { useAppColorScheme } from "@/lib/theme";

const APath = Animated.createAnimatedComponent(Path);
const AG = Animated.createAnimatedComponent(G);
const AEllipse = Animated.createAnimatedComponent(Ellipse);

export const GRILL_RATIO = 208 / 420;

/** The skewer over charcoal. `turn` is its angle in radians; `heat` lights the charcoal from 0 to 1. */
export function Grill({ width, turn, heat }: { width: number; turn: SharedValue<number>; heat: SharedValue<number> }) {
  const dark = useAppColorScheme() === "dark";
  const first = useMemo(() => skewerAt(0), []);
  const paths = useDerivedValue<SkewerPaths>(() => skewerAt(turn.value));
  const body = useAnimatedProps(() => ({ d: paths.value.even + paths.value.odd }));
  const even = useAnimatedProps(() => ({ d: paths.value.even }));
  const seams = useAnimatedProps(() => ({ d: paths.value.seams }));
  const crust = useAnimatedProps(() => ({ d: paths.value.crust }));
  const glaze = useAnimatedProps(() => ({ d: paths.value.glaze }));
  const glow = useAnimatedProps(() => ({ opacity: heat.value * (0.88 + 0.12 * Math.sin(turn.value * 2.3)) }));

  return (
    <Svg width={width} height={width * GRILL_RATIO} viewBox="-210 -78 420 208">
      <Defs>
        <LinearGradient id="cook" x1="0" y1="-60" x2="0" y2="60" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFE2B0" stopOpacity={0.34} />
          <Stop offset="0.3" stopColor="#FFE2B0" stopOpacity={0} />
          <Stop offset="0.55" stopColor="#4A1712" stopOpacity={0} />
          <Stop offset="1" stopColor="#4A1712" stopOpacity={0.62} />
        </LinearGradient>
        <LinearGradient id="lit" x1="0" y1="18" x2="0" y2="60" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#F0432E" stopOpacity={0} />
          <Stop offset="1" stopColor="#F0432E" stopOpacity={0.6} />
        </LinearGradient>
        <RadialGradient id="bed" cx="50%" cy="50%" r="50%" fx="50%" fy="50%">
          <Stop offset="0" stopColor="#E5394A" stopOpacity={dark ? 0.5 : 0.24} />
          <Stop offset="1" stopColor="#E5394A" stopOpacity={0} />
        </RadialGradient>
      </Defs>

      <AEllipse cx={0} cy={88} rx={200} ry={40} fill="url(#bed)" animatedProps={glow} />

      <Rect x={-210} y={-4} width={420} height={8} rx={4} fill={dark ? "#8F8883" : "#8A8480"} />
      <Rect x={-210} y={-3} width={420} height={2.4} rx={1.2} fill={dark ? "#C9C2BC" : "#C4BEB9"} />

      <APath d={first.even + first.odd} fill="#A9501F" animatedProps={body} />
      <APath d={first.even} fill="#C4682B" animatedProps={even} />
      <APath d={first.seams} stroke="#6E2C14" strokeWidth={1.8} strokeLinecap="round" fill="none" animatedProps={seams} />
      <APath d={first.glaze} fill="#E9A052" animatedProps={glaze} />
      <APath d={first.crust} fill="#45190F" animatedProps={crust} />
      <APath d={first.even + first.odd} fill="url(#cook)" animatedProps={body} />
      <AG animatedProps={glow}>
        <APath d={first.even + first.odd} fill="url(#lit)" animatedProps={body} />
      </AG>

      {[true, false].map((back) => (
        <G key={String(back)}>
          <Path
            d={coals.filter((c) => c.back === back).map((c) => c.d).join("")}
            fill={dark ? "#4A4542" : "#3A3A3A"}
            stroke={dark ? "#1C1A19" : "#F6F1ED"}
            strokeWidth={1.4}
            strokeLinejoin="round"
          />
          {Array.from({ length: COAL_GROUPS }, (_, g) => (
            <Embers key={g} group={g} back={back} turn={turn} heat={heat} />
          ))}
        </G>
      ))}
    </Svg>
  );
}

/** One stretch of charcoal, lit in turn and then breathing out of step with its neighbours. */
function Embers({ group, back, turn, heat }: { group: number; back: boolean; turn: SharedValue<number>; heat: SharedValue<number> }) {
  const d = coals.filter((c) => c.group === group && c.back === back).map((c) => c.ember).join("");
  const props = useAnimatedProps(() => {
    const lit = Math.min(1, Math.max(0, heat.value * (COAL_GROUPS + 1) - group));
    return { opacity: lit * (0.8 + 0.2 * Math.sin(turn.value * 3.1 + group * 1.9 + (back ? 1 : 0))) };
  });
  return <APath d={d} fill="#F0432E" stroke="#FFB067" strokeWidth={0.9} strokeLinejoin="round" animatedProps={props} />;
}
