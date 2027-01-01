import { onlineManager } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

/** False as soon as the device loses its connection. */
export const useOnline = () =>
  useSyncExternalStore(
    (run) => onlineManager.subscribe(run),
    () => onlineManager.isOnline(),
  );

export const saveFailed = (text = "لم يُحفظ التغيير. حاول مرة أخرى.") =>
  toast.error(onlineManager.isOnline() ? text : "لا يوجد اتصال بالإنترنت، ولم يُحفظ التغيير.");

/** The browser asks before a reload or a closed tab throws typed work away. */
export function useUnsavedWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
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
const chosen = () => (localStorage.getItem("appearance") ?? "system") as Appearance;

/** Runs in the page's head, so a dark screen never flashes white first. */
export const APPEARANCE_SCRIPT = `var a=localStorage.getItem("appearance")||"system";document.documentElement.classList.toggle("dark",a==="dark"||a==="system"&&matchMedia("${DARK}").matches)`;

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
      localStorage.setItem("appearance", next);
      set(next);
    },
  ] as const;
}
