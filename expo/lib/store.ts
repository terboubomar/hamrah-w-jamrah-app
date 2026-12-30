import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useSyncExternalStore } from "react";

import { getMenu, type Menu, type MenuItem } from "./api";
import { branches, type Branch, type Place } from "./branches";

// One small store for the menu, the cart and the last order.

export type CartLine = {
  key: string;
  itemId: string;
  name: string;
  choiceIds: string[];
  choiceNames: string[];
  unitPrice: number;
  quantity: number;
};
export type Service = "pickup" | "delivery";
export type Address = { details: string; place: Place | null };
type State = {
  address: Address | null;
  branch: Branch;
  service: Service;
  menu: Menu | null;
  menuError: string | null;
  cart: CartLine[];
  lastOrder: string | null;
  customer: { name: string; phone: string };
};

const LAST_ORDER = "hamrah.last-order";
const CUSTOMER = "hamrah.customer";
const ADDRESS = "hamrah.address";

let state: State = { address: null, branch: branches[0], service: "pickup", menu: null, menuError: null, cart: [], lastOrder: null, customer: { name: "", phone: "" } };
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const notify of listeners) notify();
}

export function useStore(): State {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => state,
    () => state,
  );
}

export const chooseBranch = (branch: Branch) => set({ branch });
export const chooseService = (service: Service) => set({ service });

export async function loadMenu() {
  try {
    set({ menu: await getMenu(), menuError: null });
  } catch (error) {
    set({ menuError: (error as Error).message });
  }
}

export async function loadSaved() {
  const [order, customer, address] = await Promise.all([LAST_ORDER, CUSTOMER, ADDRESS].map((key) => AsyncStorage.getItem(key)));
  set({
    lastOrder: order,
    ...(customer ? { customer: JSON.parse(customer) as State["customer"] } : {}),
    ...(address ? { address: JSON.parse(address) as Address } : {}),
  });
}

/** Loads the menu when a screen opens without it, such as from a deep link. */
export function useMenu(): Menu | null {
  const { menu } = useStore();
  useEffect(() => {
    if (!state.menu) void loadMenu();
  }, []);
  return menu;
}

/** `choiceIds` look like "option:choice", which is what the server expects. */
export function addToCart(item: MenuItem, choiceIds: string[], quantity: number) {
  const picked = item.options.flatMap((o) => o.choices.filter((c) => choiceIds.includes(`${o.id}:${c.id}`)));
  const key = [item.id, ...[...choiceIds].sort()].join("|");
  const found = state.cart.find((l) => l.key === key);
  if (found) return setQuantity(key, Math.min(20, found.quantity + quantity));
  set({
    cart: [
      ...state.cart,
      {
        key,
        itemId: item.id,
        name: item.name,
        choiceIds,
        choiceNames: picked.map((c) => c.name),
        unitPrice: item.price + picked.reduce((sum, c) => sum + c.price, 0),
        quantity,
      },
    ],
  });
}

export function setQuantity(key: string, quantity: number) {
  set({
    cart: quantity < 1 ? state.cart.filter((l) => l.key !== key) : state.cart.map((l) => (l.key === key ? { ...l, quantity } : l)),
  });
}

export function clearCart() {
  set({ cart: [] });
}

export function saveOrder(token: string | null) {
  set({ lastOrder: token });
  void (token ? AsyncStorage.setItem(LAST_ORDER, token) : AsyncStorage.removeItem(LAST_ORDER));
}

export function saveCustomer(customer: State["customer"]) {
  set({ customer });
  void AsyncStorage.setItem(CUSTOMER, JSON.stringify(customer));
}

export function saveAddress(address: Address) {
  set({ address });
  void AsyncStorage.setItem(ADDRESS, JSON.stringify(address));
}

export const cartTotal = (cart: CartLine[]) => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

export const sar = (halalas: number) => `${(halalas / 100).toFixed(2).replace(/\.00$/, "")}\u00A0ر.س`;
