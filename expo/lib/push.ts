import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, TurboModuleRegistry } from "react-native";
import type * as OneSignalModule from "react-native-onesignal";

import { saveOffers, useStore } from "./store";

/** This app's public name at OneSignal. It cannot send anything: the key that can stays on the website. */
const APP_ID = "a4d44c8a-fb29-4373-9b84-61698eafddea";

// A test build made before notifications were added lacks this module, and importing it there would crash the app.
const OneSignal = TurboModuleRegistry.get("OneSignal")
  ? (require("react-native-onesignal") as typeof OneSignalModule).OneSignal
  : null;

/** Called once from the root layout, so a tapped notification opens its order even when the app was closed. */
export function startPush() {
  if (!OneSignal) return;
  OneSignal.initialize(APP_ID);
  OneSignal.Notifications.addEventListener("click", ({ notification }: OneSignalModule.NotificationClickEvent) => {
    const { order } = (notification.additionalData ?? {}) as { order?: unknown };
    if (typeof order === "string" && /^[0-9a-f-]{36}$/.test(order)) router.navigate(`/order/${order}`);
  });
}

/** Records at OneSignal whether this customer wants offers. False when the phone does not allow notifications. */
export async function setOffers(on: boolean) {
  if (!on) OneSignal?.User.removeTag("offers");
  else if (!(await OneSignal?.Notifications.requestPermission(true))) return false;
  else OneSignal?.User.addTag("offers", "1");
  saveOffers(on);
  return true;
}

/** Notifications for the order named by `pushId`; the order opened last wins. `ask` is null when there is nothing to offer. */
export function useOrderUpdates(pushId: string | null | undefined) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const { offers } = useStore();

  useEffect(() => {
    if (!OneSignal || !pushId) return;
    OneSignal.login(pushId);
    // Each order is a new name at OneSignal, so the customer's choice, yes or no, has to follow it.
    if (offers) OneSignal.User.addTag("offers", "1");
    else OneSignal.User.removeTag("offers");
    const read = () => void OneSignal.Notifications.getPermissionAsync().then(setAllowed);
    read();
    // The person may change it in Settings while the app is in the background.
    const sub = AppState.addEventListener("change", (state) => state === "active" && read());
    return () => sub.remove();
  }, [pushId, offers]);

  // After a refusal the system no longer asks, so this offers the phone's settings instead.
  const ask = useCallback(async () => setAllowed((await OneSignal?.Notifications.requestPermission(true)) ?? false), []);
  return { on: allowed === true, ask: allowed === false ? ask : null };
}
