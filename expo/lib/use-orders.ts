import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

import { isActive } from "./orders";
import { refreshOrders, useStore } from "./store";

/** The customer's orders, kept fresh while the screen is in front: often when one is on its way, once otherwise. */
export function useOrders() {
  const { orders, loaded } = useStore();
  const active = orders.filter(isActive);
  const running = active.length > 0;
  useFocusEffect(
    useCallback(() => {
      void refreshOrders();
      const timer = running ? setInterval(() => void refreshOrders(), 12_000) : null;
      const back = AppState.addEventListener("change", (state) => state === "active" && void refreshOrders());
      return () => {
        if (timer) clearInterval(timer);
        back.remove();
      };
    }, [running]),
  );
  return { orders, active, loaded };
}
