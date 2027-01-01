import { useRef } from "react";

/** A page kept in the background does not take its portals with it, so they are hidden here. */
export const hideWithPage = (element: HTMLElement | null) => {
  if (!element) return;
  element.style.display = "";
  return () => {
    element.style.display = "none";
  };
};

/** Radix gives the focus back to a trigger only. Our panels open from state, without one. */
export function useFocusReturn() {
  const from = useRef<Element | null>(null);
  return {
    onOpenAutoFocus: () => {
      const at = document.activeElement;
      // A menu is gone by then, so the focus goes back to the button that opened it.
      const menu = at?.closest("[role=menu]")?.getAttribute("aria-labelledby");
      from.current = menu ? document.getElementById(menu) : at;
    },
    onCloseAutoFocus: (event: Event) => {
      if (!(from.current instanceof HTMLElement) || !from.current.isConnected) return;
      event.preventDefault();
      from.current.focus({ preventScroll: true });
    },
  };
}
