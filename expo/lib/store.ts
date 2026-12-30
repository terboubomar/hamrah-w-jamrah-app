import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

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
export type Address = { place: Place; street: string; building: string; unit: string; landmark: string };
export type Session = { phone: string; session: string };
type State = {
  address: Address | null;
  /** The pin just confirmed on the map, before its details are saved. */
  place: Place | null;
  branch: Branch;
  service: Service;
  menu: Menu | null;
  menuError: string | null;
  cart: CartLine[];
  lastOrder: string | null;
  customer: { name: string; phone: string };
  /** Proof from the server that `phone` was confirmed by SMS. */
  session: Session | null;
};

const LAST_ORDER = "hamrah.last-order";
const CUSTOMER = "hamrah.customer";
const ADDRESS = "hamrah.address";
const MENU = "hamrah.menu";

let state: State = { address: null, place: null, branch: branches[0], service: "pickup", menu: null, menuError: null, cart: [], lastOrder: null, customer: { name: "", phone: "" }, session: null };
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
    const menu = await getMenu();
    set({ menu, menuError: null });
    void AsyncStorage.setItem(MENU, JSON.stringify(menu));
  } catch (error) {
    set({ menuError: (error as Error).message });
  }
}

export async function loadSaved() {
  const [order, customer, address, menu, session] = await Promise.all([...[LAST_ORDER, CUSTOMER, ADDRESS, MENU].map((key) => AsyncStorage.getItem(key)), secret.get()]);
  set({
    lastOrder: order ?? null,
    ...(session ? { session: JSON.parse(session) as Session } : {}),
    ...(customer ? { customer: JSON.parse(customer) as State["customer"] } : {}),
    ...(address && "street" in JSON.parse(address) ? { address: JSON.parse(address) as Address } : {}),
    // Yesterday's menu shows at once while today's loads; the server prices every order anyway.
    ...(menu && !state.menu ? { menu: JSON.parse(menu) as Menu } : {}),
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

// The phone's keychain keeps the session; a browser has none.
const SESSION = "hamrah.session";
const web = Platform.OS === "web";
const secret = {
  get: () => (web ? AsyncStorage.getItem(SESSION) : SecureStore.getItemAsync(SESSION).catch(() => null)),
  set: (value: string) => (web ? AsyncStorage.setItem(SESSION, value) : SecureStore.setItemAsync(SESSION, value)),
  remove: () => (web ? AsyncStorage.removeItem(SESSION) : SecureStore.deleteItemAsync(SESSION)),
};

export function signIn(session: Session) {
  set({ session });
  saveCustomer({ ...state.customer, phone: session.phone });
  void secret.set(JSON.stringify(session));
}

export function signOut() {
  set({ session: null });
  void secret.remove();
}

export const choosePlace = (place: Place) => set({ place });
export const addressText = (a: Address) => [a.street, /^[\d٠-٩]+$/.test(a.building) ? `منزل ${a.building}` : a.building, a.unit, a.landmark].filter(Boolean).join("، ");

export function saveAddress(address: Address) {
  set({ address });
  void AsyncStorage.setItem(ADDRESS, JSON.stringify(address));
}

export const cartTotal = (cart: CartLine[]) => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

export const sar = (halalas: number) => `${(halalas / 100).toFixed(2).replace(/\.00$/, "")}\u00A0ر.س`;
