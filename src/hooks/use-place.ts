import { useState, useSyncExternalStore } from "react";

import { useNow } from "@/hooks/use-panel";
import { periodInput, presetRange, type Period, type Preset } from "@/lib/period";

// The address of a report holds everything that decides its figures, so back, reload and a saved link all work:
// #reports/records?p=last7&c=previous&list=rejected
// What someone searched for (a phone number, a payment reference) is never put there.

export const address = () => window.location.hash.slice(1);
/** How far down each address was when it was left. */
export const places = new Map<string, number>();
// A step forward, until its address arrives. Without one, the change was the back or forward button.
let step = false;
const forward = () => {
  places.set(address(), window.scrollY);
  step = true;
  // A link to the page that is already open changes nothing.
  setTimeout(() => {
    step = false;
  }, 300);
};
/** For links to another page: it starts at its top, and going back finds the old place. */
export const top = () => {
  forward();
  window.scrollTo(0, 0);
};
/** After a change of address. Back and forward return to where that page was left. */
export function returnToPlace() {
  const place = places.get(address());
  if (!step && place !== undefined) window.scrollTo(0, place);
}

export const onHash = (run: () => void) => {
  const change = (event: HashChangeEvent) => {
    // Read before React swaps the page: afterwards a shorter page has already moved it.
    if (!step) places.set(new URL(event.oldURL).hash.slice(1), window.scrollY);
    run();
  };
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
};

export function parsePlace(hash: string) {
  const [path = "", query = ""] = hash.split("?");
  const [page = "", tab = ""] = path.split("/");
  return { page, tab, query: new URLSearchParams(query) };
}

const KEYS = ["p", "from", "to", "c", "cf", "ct"];
// The side menu's links carry no period, so the one that was open last is used again.
let lastPeriod = "";

export function readPeriod(query: URLSearchParams, now: number): Period {
  const from = query.has("p") || query.has("from") ? query : new URLSearchParams(lastPeriod);
  const get = (key: string) => from.get(key) ?? undefined;
  const preset = get("p") ?? null;
  const range = { from: get("from"), to: get("to") };
  const standard = (p: Preset) => ({ preset: p, ...presetRange(p, now) });
  const found = periodInput.safeParse({
    preset,
    ...range,
    // A named period moves with the days. Its dates are not in the address.
    ...(preset && presetRange(preset as Preset, now)),
    compare: get("c") ?? "previous",
    compareFrom: get("cf"),
    compareTo: get("ct"),
  });
  return found.success ? found.data : { ...standard("last7"), compare: "previous" };
}

export function writePeriod(period: Period) {
  const query = new URLSearchParams();
  if (period.preset) query.set("p", period.preset);
  else {
    query.set("from", period.from);
    query.set("to", period.to);
  }
  query.set("c", period.compare);
  if (period.compare === "custom") {
    query.set("cf", period.compareFrom!);
    query.set("ct", period.compareTo!);
  }
  return query;
}

type More = Record<string, string | number | null | undefined>;
const withMore = (path: string, query: URLSearchParams, more: More) => {
  for (const [key, value] of Object.entries(more))
    if (value === null || value === undefined || value === "") query.delete(key);
    else query.set(key, String(value));
  return `#${path}?${query}`;
};

/** The place of one page of the panel. While another page is open it stays where it was. */
export function usePlace(page: string) {
  const hash = useSyncExternalStore(onHash, address, () => "");
  // No address at all is the first page.
  const mine = (parsePlace(hash).page || "home") === page;
  const [last, setLast] = useState(mine ? hash : page);
  if (mine && hash !== last) setLast(hash);
  const { tab, query } = parsePlace(mine ? hash : last);
  const now = useNow(60_000);
  const period = readPeriod(query, now);
  if (mine) lastPeriod = writePeriod(period).toString();
  const path = tab ? `${page}/${tab}` : page;
  return {
    tab,
    query,
    period,
    now,
    /** Another page with the same period. `to` may bring settings of its own. */
    link: (to: string, more: More = {}) => {
      const [target = "", own = ""] = to.split("?");
      return withMore(target, writePeriod(period), {
        ...Object.fromEntries(new URLSearchParams(own)),
        ...more,
      });
    },
    /** The same page with something changed. */
    change: (more: More) => {
      forward();
      window.location.hash = withMore(path, new URLSearchParams(query), more);
    },
    setPeriod: (next: Period) => {
      forward();
      const kept = new URLSearchParams(query);
      for (const key of [...KEYS, "page", "step"]) kept.delete(key);
      window.location.hash = withMore(path, writePeriod(next), Object.fromEntries(kept));
    },
  };
}
export type Place = ReturnType<typeof usePlace>;
