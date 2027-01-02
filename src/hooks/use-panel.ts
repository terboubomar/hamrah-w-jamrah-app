import {
  onlineManager,
  useMutation,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useId,
  useInsertionEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import { store, stored } from "@/lib/storage";

/** False as soon as the device loses its connection. */
export const useOnline = () =>
  useSyncExternalStore(
    (run) => onlineManager.subscribe(run),
    () => onlineManager.isOnline(),
  );

type Failure = { id: number; text: string; at: number };
let failures: Failure[] = [];
const failureReaders = new Set<() => void>();
const setFailures = (next: Failure[]) => {
  failures = next;
  failureReaders.forEach((run) => run());
};
/** What did not work lately. A message on the screen is easy to miss in a rush, so the bell keeps it. */
export const useFailures = () =>
  useSyncExternalStore(
    (run) => {
      failureReaders.add(run);
      return () => failureReaders.delete(run);
    },
    () => failures,
  );
export const clearFailures = () => setFailures([]);

export function saveFailed(text = "لم يُحفظ التغيير. حاول مرة أخرى.") {
  const said = onlineManager.isOnline() ? text : "لا يوجد اتصال بالإنترنت، ولم يُحفظ التغيير.";
  toast.error(said);
  const at = Date.now();
  setFailures([{ id: (failures[0]?.id ?? 0) + 1, text: said, at }, ...failures].slice(0, 5));
}

const unsaved = new Set<{ name: string }>();
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/** What would be lost if this tab closed or the employee signed out now. */
export const unsavedWork = () => [...new Set([...unsaved].map((work) => work.name))];

/**
 * Counts typed work until it is saved or thrown away, and asks before the tab closes.
 * An insertion effect, because a page hidden by <Activity> stops its other effects,
 * and its typed work is still there.
 */
export function useUnsavedWarning(changed: boolean, name: string) {
  useInsertionEffect(() => {
    if (!changed) return;
    const work = { name };
    unsaved.add(work);
    window.addEventListener("beforeunload", warn);
    return () => {
      unsaved.delete(work);
      if (!unsaved.size) window.removeEventListener("beforeunload", warn);
    };
  }, [changed, name]);
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (run) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", run);
      return () => media.removeEventListener("change", run);
    },
    () => window.matchMedia(query).matches,
  );
}

export type Appearance = "system" | "light" | "dark";
const DARK = "(prefers-color-scheme: dark)";
const chosen = (): Appearance => {
  const value = stored("appearance");
  return value === "light" || value === "dark" ? value : "system";
};

/** Runs in the page's head, so a dark screen never flashes white first. */
export const APPEARANCE_SCRIPT = `var a;try{a=localStorage.getItem("appearance")}catch(e){}document.documentElement.classList.toggle("dark",a==="dark"||a!=="light"&&matchMedia("${DARK}").matches)`;

/** Light, dark or like the device. Saved on this device only. */
export function useAppearance() {
  const [appearance, set] = useState(chosen);
  const systemDark = useMedia(DARK);
  useEffect(() => {
    const now = chosen();
    document.documentElement.classList.toggle(
      "dark",
      now === "dark" || (now === "system" && systemDark),
    );
  }, [appearance, systemDark]);
  return [
    appearance,
    (next: Appearance) => {
      store("appearance", next);
      set(next);
    },
  ] as const;
}

// One clock for every timer on the screen. It follows the server, because a tablet's own clock can be wrong.
let skew = 0;
/** `sent` and `received` are this device's times around the request. */
export function setServerTime(server: number, sent: number, received: number) {
  const found = server - (sent + received) / 2;
  // Less than that is only the network.
  if (Math.abs(found - skew) > 1500) skew = found;
}
export const toServerTime = (device: number) => device + skew;

const ticking = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
const tick = () => ticking.forEach((run) => run());
function onTick(run: () => void) {
  ticking.add(run);
  if (!timer) {
    timer = setInterval(tick, 1000);
    // A sleeping device stops the interval, so it catches up as soon as the page is seen again.
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    ticking.delete(run);
    if (ticking.size) return;
    clearInterval(timer);
    timer = undefined;
    document.removeEventListener("visibilitychange", tick);
  };
}
/** The time now, changing every `step` milliseconds. */
export const useNow = (step = 1000) =>
  useSyncExternalStore(
    onTick,
    () => Math.floor(toServerTime(Date.now()) / step) * step,
    () => 0,
  );

/** True while the element has at least this width, whatever the size of the window. */
export function useWide(least: number) {
  const [wide, setWide] = useState(false);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (!element) return;
      const look = new ResizeObserver(() => setWide(element.offsetWidth >= least));
      look.observe(element);
      return () => look.disconnect();
    },
    [least],
  );
  return [ref, wide] as const;
}

/** A change that must go out once: a second press before the answer does nothing. */
export function useSaveOnce<V>(options: UseMutationOptions<unknown, Error, V>) {
  const key = ["save-once", useId()];
  const client = useQueryClient();
  const save = useMutation({ ...options, mutationKey: key });
  return {
    ...save,
    mutate: (value: V) => {
      if (!client.isMutating({ mutationKey: key })) save.mutate(value);
    },
  };
}
