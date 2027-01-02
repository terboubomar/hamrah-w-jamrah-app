import { useNow } from "@/hooks/use-panel";
import {
  formatSpan,
  healthNames,
  stageNames,
  timing,
  type Health,
  type Operations,
} from "@/lib/operations";

const healthLook: Record<Health, string> = {
  normal: "text-muted-foreground",
  near: "text-warning",
  late: "rounded-full bg-warning-subtle px-2.5 py-0.5 text-warning",
  critical: "rounded-full bg-destructive-subtle px-2.5 py-0.5 text-destructive",
};

type Timed = { order: Parameters<typeof timing>[0]; ops: Operations };

/** The time in this stage. Only this small part is drawn again every second. */
export function StageTimer({ order, ops }: Timed) {
  const { stage, seconds, health } = timing(order, useNow(), ops);
  if (!stage || seconds === null) return null;
  return (
    <span
      data-health={health}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-bold ${healthLook[health]}`}
    >
      <span className="sr-only">{stageNames[stage]} منذ </span>
      <span className="text-lg tabular-nums">{formatSpan(seconds)}</span>
      {health !== "normal" && <span className="text-sm">{healthNames[health]}</span>}
    </span>
  );
}

/** From reaching the branch until it was closed, or until now. */
export function TotalTime({ order, ops }: Timed) {
  const { total } = timing(order, useNow(), ops);
  return <span className="tabular-nums">{total === null ? "غير معروف" : formatSpan(total)}</span>;
}
