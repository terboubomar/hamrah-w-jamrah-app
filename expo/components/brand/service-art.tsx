import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { HAMRAH, JAMRAH } from "@/components/brand/logo";

function Mark({ x, y, width }: { x: number; y: number; width: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${width / 1000})`}>
      <Path d={HAMRAH} fill="#BE1E2D" fillRule="evenodd" />
      <Path d={JAMRAH} fill="#3A3A3A" fillRule="evenodd" />
    </G>
  );
}

/** A shawarma wrap standing in its foil. */
function Wrap({ x, y, tilt }: { x: number; y: number; tilt: number }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${tilt})`}>
      <Path d="M-13 60V-2Q-13 -16 0 -16Q13 -16 13 -2V60Z" fill="#E8B777" />
      <Path d="M-9 -8Q0 -21 9 -8Q0 -3 -9 -8Z" fill="#8A3D1B" />
      <Path d="M-6 -10Q-2 -16 2 -11M3 -9Q6 -13 8 -8" stroke="#7FA650" strokeWidth={2.6} strokeLinecap="round" fill="none" />
      <Path d="M-10 6L2 1M-9 14L8 7" stroke="#A9602A" strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M-14 22L-6 17L1 23L8 17L14 21V62H-14Z" fill="#D9D5D1" />
      <Path d="M-8 28L-3 44M5 26L2 46" stroke="#B4AEA9" strokeWidth={1.8} strokeLinecap="round" />
    </G>
  );
}

export function PickupArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 140 140">
      <Wrap x={52} y={28} tilt={-9} />
      <Wrap x={86} y={24} tilt={8} />
      <Path d="M22 52H118L124 134H16Z" fill="#F6F1ED" />
      <Path d="M100 52H118L124 134H108Z" fill="#E3D9D1" />
      <Path d="M22 52L29 46L36 52L43 46L50 52L57 46L64 52L71 46L78 52L85 46L92 52L99 46L106 52L112 46L118 52Z" fill="#F6F1ED" />
      <Mark x={34} y={66} width={62} />
    </Svg>
  );
}

export function DeliveryArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 150 150">
      {/* Heading left, the way the reader moves on. */}
      <Rect x={84} y={26} width={58} height={56} rx={7} fill="#F6F1ED" />
      <Path d="M84 38V33Q84 26 91 26H135Q142 26 142 33V38Z" fill="#E3D9D1" />
      <Mark x={95} y={43} width={36} />
      <Path d="M78 88H140Q146 88 146 94Q146 101 138 101H128Q116 101 112 118H56Q50 118 48 112L36 62H46L57 100H72Q74 88 78 88Z" fill="#BE1E2D" />
      <Path d="M74 80H128Q133 80 133 85V88H72Q70 80 74 80Z" fill="#1C1A19" />
      <Path d="M41 64L30 122" stroke="#C4BEB9" strokeWidth={5} strokeLinecap="round" />
      <Path d="M36 62Q30 62 28 74L24 96Q34 98 44 92Z" fill="#BE1E2D" />
      <Path d="M52 52L38 56L40 64" stroke="#C4BEB9" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Circle cx={30} cy={74} r={4.5} fill="#FFE2B0" />
      {[28, 122].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={124} r={17} fill="#1C1A19" />
          <Circle cx={x} cy={124} r={8} fill="#C4BEB9" />
          <Circle cx={x} cy={124} r={3} fill="#1C1A19" />
        </G>
      ))}
    </Svg>
  );
}
