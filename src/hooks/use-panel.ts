import { onlineManager } from "@tanstack/react-query";
import { useEffect, useInsertionEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { store, stored } from "@/lib/storage";

/** False as soon as the device loses its connection. */
export const useOnline = () =>
  useSyncExternalStore(
    (run) => onlineManager.subscribe(run),
    () => onlineManager.isOnline(),
  );

export const saveFailed = (text = "لم يُحفظ التغيير. حاول مرة أخرى.") =>
  toast.error(onlineManager.isOnline() ? text : "لا يوجد اتصال بالإنترنت، ولم يُحفظ التغيير.");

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
