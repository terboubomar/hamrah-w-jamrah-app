/**
 * The geometry of a horizontal shawarma skewer turning over charcoal.
 *
 * Every slice, crust mark and glaze mark sits on a cylinder. A frame projects them for the current angle, so marks
 * come over the top, widen as they face the viewer and narrow again as they roll under.
 */
const SLICES = 18;
const STEP = 19;
const RADIUS = 56;

type Mark = { slice: number; angle: number; reach: number; half: number; shift: number; glaze: boolean };

// A fixed seed: the same skewer on every phone and every launch.
let seed = 7;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}

const slices = Array.from({ length: SLICES }, (_, i) => {
  const along = (i / (SLICES - 1)) * 2 - 1;
  // Fuller in the middle, trimmed at both ends, no two slices alike.
  return { x: along * ((SLICES - 1) / 2) * STEP, r: RADIUS * (1 - 0.2 * along ** 4) * (0.95 + random() * 0.1), phase: random() * 6.28 };
});
const marks: Mark[] = slices.flatMap((_, slice) => [
  // Long charred ridges on the rim of a slice, broken at random.
  ...Array.from({ length: 4 }, () => ({
    slice,
    angle: random() * Math.PI * 2,
    reach: 0.22 + random() ** 2 * 0.75,
    half: 1.6 + random() * 2.6,
    shift: 5 + random() * 5,
    glaze: false,
  })),
  // Small burnt flecks anywhere on the face.
  ...Array.from({ length: 3 }, () => ({
    slice,
    angle: random() * Math.PI * 2,
    reach: 0.05 + random() * 0.09,
    half: 2 + random() * 2.6,
    shift: (random() - 0.5) * 14,
    glaze: false,
  })),
  // Fat catching the light.
  ...Array.from({ length: 3 }, () => ({
    slice,
    angle: random() * Math.PI * 2,
    reach: 0.1 + random() * 0.32,
    half: 1.2 + random() * 1.7,
    shift: -6 + random() * 7,
    glaze: true,
  })),
]);

export type SkewerPaths = { even: string; odd: string; seams: string; crust: string; glaze: string };

export function skewerAt(turn: number): SkewerPaths {
  "worklet";
  const n = (v: number) => Math.round(v * 10) / 10;
  // How far a slice leans at a height: the meat is packed at a slight slant.
  const lean = (sin: number) => sin * 6;
  const out = { even: "", odd: "", seams: "", crust: "", glaze: "" };
  const radii: number[] = [];

  for (let i = 0; i < slices.length; i++) {
    const s = slices[i];
    // The outline is uneven, so the edge itself moves as the skewer turns.
    const top = -s.r * (1 + 0.05 * Math.sin(turn + s.phase));
    const bottom = s.r * (1 + 0.05 * Math.sin(turn + s.phase + Math.PI));
    radii.push((bottom - top) / 2);
    const w = STEP * 0.62;
    const a = s.x + lean(-1);
    const b = s.x + lean(1);
    const d =
      `M${n(a - w)} ${n(top + 9)}Q${n(a - w * 0.7)} ${n(top)} ${n(a)} ${n(top)}Q${n(a + w * 0.8)} ${n(top)} ${n(a + w)} ${n(top + 9)}` +
      `Q${n(s.x + w + 4)} 0 ${n(b + w)} ${n(bottom - 9)}Q${n(b + w * 0.7)} ${n(bottom)} ${n(b)} ${n(bottom)}` +
      `Q${n(b - w * 0.8)} ${n(bottom)} ${n(b - w)} ${n(bottom - 9)}Q${n(s.x - w + 4)} 0 ${n(a - w)} ${n(top + 9)}Z`;
    if (i % 2) out.odd += d;
    else out.even += d;
    if (i < slices.length - 1) {
      const x = s.x + STEP / 2;
      out.seams += `M${n(x + lean(-1))} ${n(top + 10)}Q${n(x + 4)} 0 ${n(x + lean(1))} ${n(bottom - 10)}`;
    }
  }

  const edge = Math.PI / 2;
  for (const m of marks) {
    let angle = (m.angle + turn) % (Math.PI * 2);
    if (angle > Math.PI) angle -= Math.PI * 2;
    const from = Math.max(-edge, angle - m.reach);
    const to = Math.min(edge, angle + m.reach);
    if (to - from < 0.04) continue;
    const r = radii[m.slice] * 0.9;
    const x = slices[m.slice].x + m.shift;
    const s0 = Math.sin(from);
    const s1 = Math.sin(to);
    const mid = Math.sin((from + to) / 2);
    // Marks thin out towards the rim, where the surface turns away.
    const h = m.half * (0.35 + 0.65 * Math.cos((from + to) / 2));
    const y0 = s0 * r;
    const y1 = s1 * r;
    const third = (y1 - y0) / 3;
    const c = x + lean(mid) + 2;
    const d =
      `M${n(x + lean(s0))} ${n(y0)}C${n(c + h * 1.5)} ${n(y0 + third * 0.4)} ${n(c + h * 1.1)} ${n(y1 - third)} ${n(x + lean(s1))} ${n(y1)}` +
      `C${n(c - h * 1.3)} ${n(y1 - third * 0.5)} ${n(c - h * 0.5)} ${n(y0 + third)} ${n(x + lean(s0))} ${n(y0)}Z`;
    if (m.glaze) out.glaze += d;
    else out.crust += d;
  }
  return out;
}

export type Coal = { d: string; ember: string; group: number; back: boolean };
export const COAL_GROUPS = 4;

/** Charcoal under the skewer, right to left: group 0 lights first. */
export const coals: Coal[] = Array.from({ length: 22 }, (_, i) => {
  const back = i % 2 === 0;
  const x = 188 - i * 17.9 + (random() - 0.5) * 6;
  const y = (back ? 92 : 103) + (random() - 0.5) * 4;
  const w = 15 + random() * 5;
  const h = 9 + random() * 4;
  const j = () => (random() - 0.5) * 5;
  const p = [
    [x - w, y + j()],
    [x - w * 0.55 + j(), y - h],
    [x + w * 0.45 + j(), y - h * 0.9],
    [x + w, y - h * 0.2 + j()],
    [x + w * 0.7, y + h],
    [x - w * 0.7, y + h],
  ];
  const f = (v: number) => v.toFixed(1);
  const tilt = j();
  return {
    d: `M${p.map(([a, b]) => `${f(a)} ${f(b)}`).join("L")}Z`,
    // The hot face: a broken strip along the top edge.
    ember: `M${f(p[1][0] + 2)} ${f(p[1][1] + 2)}L${f(p[2][0] - 1)} ${f(p[2][1] + 2)}L${f(x + w * 0.62)} ${f(y - 1 + tilt * 0.4)}L${f(x + 1)} ${f(y + 2 - tilt * 0.5)}L${f(x - w * 0.6)} ${f(y - 1)}Z`,
    back,
    group: Math.min(COAL_GROUPS - 1, Math.floor((i / 22) * COAL_GROUPS)),
  };
});
