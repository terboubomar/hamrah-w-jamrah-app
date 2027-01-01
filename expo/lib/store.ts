import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import { type ApiError, type CustomerOrder, getMenu, getMyOrders, getOrder, type Menu, type MenuItem } from "./api";
import { branches, type Branch, type Place } from "./branches";
import { type Car, isSettled, joinNote, linesOf, removable, resolveLine, type SavedLine, type SavedOrder } from "./orders";

// One small store for the menu, the cart, the customer's details and their orders.

export type CartLine = {
  key: string;
  itemId: string;
  name: string;
  choiceIds: string[];
  choiceNames: string[];
  note?: string;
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
  /** Ids of the items the customer saved on this phone, newest first. */
  favourites: string[];
  /** What the customer always leaves out of sandwiches. */
  dislikes: string[];
  /** The car the branch brings orders to, and whether the customer last asked for that. */
  car: Car;
  /** This phone's orders, newest first. */
  orders: SavedOrder[];
  /** False until storage has answered, so an empty list is not shown as "no orders" too early. */
  loaded: boolean;
  customer: { name: string; phone: string };
  /** The customer agreed to receive offers. */
  offers: boolean;
  /** Proof from the server that `phone` was confirmed by SMS. */
  session: Session | null;
};

// Written by the first test builds, which remembered one order only.
const LAST_ORDER = "hamrah.last-order";
const ORDERS = "hamrah.orders";
const OFFERS = "hamrah.offers";
const FAVOURITES = "hamrah.favourites";
const DISLIKES = "hamrah.dislikes";
const CAR = "hamrah.car";
const KEPT_ORDERS = 40;
const CUSTOMER = "hamrah.customer";
const ADDRESS = "hamrah.address";
const MENU = "hamrah.menu";

let state: State = { address: null, place: null, branch: branches[0], service: "pickup", menu: null, menuError: null, cart: [], favourites: [], dislikes: [], car: { on: false, model: "", plate: "" }, orders: [], loaded: false, customer: { name: "", phone: "" }, offers: false, session: null };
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
  const [last, orders, customer, address, menu, offers, favourites, dislikes, car, session] = await Promise.all([
    ...[LAST_ORDER, ORDERS, CUSTOMER, ADDRESS, MENU, OFFERS, FAVOURITES, DISLIKES, CAR].map((key) => AsyncStorage.getItem(key)),
    secret.get(),
  ]);
  const saved: SavedOrder[] = orders ? JSON.parse(orders) : last ? [{ token: last, placedAt: 0, lines: null, seen: null }] : [];
  set({
    loaded: true,
    offers: offers === "1",
    ...(favourites ? { favourites: JSON.parse(favourites) as string[] } : {}),
    ...(dislikes ? { dislikes: JSON.parse(dislikes) as string[] } : {}),
    ...(car ? { car: JSON.parse(car) as Car } : {}),
    // A notification may have opened an order before storage answered.
    orders: newestFirst([...state.orders, ...saved.filter((o) => !state.orders.some((s) => s.token === o.token))]),
    ...(session ? { session: JSON.parse(session) as Session } : {}),
    ...(customer ? { customer: JSON.parse(customer) as State["customer"] } : {}),
    ...(address && "street" in JSON.parse(address) ? { address: JSON.parse(address) as Address } : {}),
    // Yesterday's menu shows at once while today's loads; the server prices every order anyway.
    ...(menu && !state.menu ? { menu: JSON.parse(menu) as Menu } : {}),
  });
  void refreshOrders();
}

/** Loads the menu when a screen opens without it, such as from a deep link. */
export function useMenu(): Menu | null {
  const { menu } = useStore();
  useEffect(() => {
    if (!state.menu) void loadMenu();
  }, []);
  return menu;
}

/**
 * `choiceIds` look like "option:choice", which is what the server expects. The same item with another note is its own line.
 * `replacing` is the key of the line being edited, whose place the new one takes.
 */
export function addToCart(item: MenuItem, choiceIds: string[], quantity: number, note = "", replacing?: string) {
  const picked = item.options.flatMap((o) => o.choices.filter((c) => choiceIds.includes(`${o.id}:${c.id}`)));
  const key = [item.id, ...[...choiceIds].sort(), ...(note ? [note] : [])].join("|");
  const same = state.cart.find((l) => l.key === key && l.key !== replacing);
  const line: CartLine = {
    key,
    itemId: item.id,
    name: item.name,
    choiceIds,
    choiceNames: picked.map((c) => c.name),
    note: note || undefined,
    unitPrice: item.price + picked.reduce((sum, c) => sum + c.price, 0),
    quantity: Math.min(20, quantity + (same?.quantity ?? 0)),
  };
  const at = same?.key ?? replacing;
  const cart = state.cart.some((l) => l.key === at) ? state.cart.map((l) => (l.key === at ? line : l)) : [...state.cart, line];
  set({ cart: same && replacing ? cart.filter((l) => l.key !== replacing) : cart });
}

/** The note a one-tap add carries: what this customer always leaves out. */
export const usualNote = (item: MenuItem, choiceIds: string[] = []) => joinNote(removable(state.menu, item, choiceIds).filter((part) => state.dislikes.includes(part)), "");

export function saveDislikes(dislikes: string[]) {
  set({ dislikes });
  void AsyncStorage.setItem(DISLIKES, JSON.stringify(dislikes));
}

export function saveCar(car: Car) {
  set({ car });
  void AsyncStorage.setItem(CAR, JSON.stringify(car));
}

export function setQuantity(key: string, quantity: number) {
  set({
    cart: quantity < 1 ? state.cart.filter((l) => l.key !== key) : state.cart.map((l) => (l.key === key ? { ...l, quantity } : l)),
  });
}

export function clearCart() {
  set({ cart: [] });
}

const newestFirst = (orders: SavedOrder[]) => [...orders].sort((a, b) => b.placedAt - a.placedAt).slice(0, KEPT_ORDERS);

function keepOrders(orders: SavedOrder[]) {
  const next = newestFirst(orders);
  set({ orders: next });
  void AsyncStorage.setItem(ORDERS, JSON.stringify(next));
  void AsyncStorage.removeItem(LAST_ORDER);
}

/** Remembers the order just placed, with the choices it needs to be ordered again. */
export function addOrder(token: string, toCar = false) {
  if (state.orders.some((o) => o.token === token)) return;
  const lines = state.cart.map(({ itemId, name, choiceIds, choiceNames, note, quantity }): SavedLine => ({ itemId, name, choiceIds, choiceNames, note, quantity }));
  const address = state.service === "delivery" && state.address ? addressText(state.address) : undefined;
  keepOrders([{ token, placedAt: Date.now(), lines, address, toCar, seen: null }, ...state.orders]);
}

/** Stores what the branch last said about an order. One that was never paid is forgotten. */
export function sawOrder(token: string, seen: CustomerOrder) {
  const rest = state.orders.filter((o) => o.token !== token);
  if (seen.paymentExpired) return keepOrders(rest);
  const known = state.orders.find((o) => o.token === token);
  if (known && JSON.stringify(known.seen) === JSON.stringify(seen)) return;
  const placedAt = known?.placedAt || Date.parse(seen.times?.new ?? "") || Date.now();
  keepOrders([{ lines: null, ...known, token, placedAt, seen }, ...rest]);
}

let refreshing: Promise<void> | null = null;
/** Asks the branch about every order that can still change, and, for a signed-in customer, about orders from other phones. */
export function refreshOrders(): Promise<void> {
  refreshing ??= (async () => {
    const open = state.orders.filter((o) => !isSettled(o)).slice(0, 8);
    const { session } = state;
    await Promise.all([
      ...open.map(async ({ token }) => {
        try {
          sawOrder(token, await getOrder(token));
        } catch (failed) {
          if ((failed as ApiError).code === "not_found") keepOrders(state.orders.filter((o) => o.token !== token));
        }
      }),
      session && getMyOrders(session.session).then(({ orders }) => state.session === session && orders.forEach(({ token, ...seen }) => sawOrder(token, seen))).catch(() => {}),
    ]);
  })().finally(() => (refreshing = null));
  return refreshing;
}

/** Puts a past order in the cart at today's prices. Returns the names of what the branch no longer sells. */
export async function reorder(order: SavedOrder): Promise<{ added: number; missing: string[] }> {
  if (!state.menu) await loadMenu();
  if (!state.menu) throw new Error(state.menuError ?? "تعذّر تحميل القائمة.");
  const { menu } = state;
  const missing: string[] = [];
  let added = 0;
  for (const line of linesOf(order)) {
    const found = resolveLine(line, menu);
    if (!found) {
      missing.push(line.name);
      continue;
    }
    addToCart(found.item, found.choiceIds, line.quantity, line.note);
    added++;
  }
  if (added && order.seen) set({ service: order.seen.fulfilment });
  return { added, missing };
}

export function toggleFavourite(id: string) {
  const favourites = state.favourites.includes(id) ? state.favourites.filter((f) => f !== id) : [id, ...state.favourites];
  set({ favourites });
  void AsyncStorage.setItem(FAVOURITES, JSON.stringify(favourites));
}

export function saveOffers(offers: boolean) {
  set({ offers });
  void AsyncStorage.setItem(OFFERS, offers ? "1" : "0");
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
  // Another customer's orders do not stay behind on a shared phone.
  if (state.session && state.session.phone !== session.phone) keepOrders([]);
  set({ session });
  saveCustomer({ ...state.customer, phone: session.phone });
  void secret.set(JSON.stringify(session));
  void refreshOrders();
}

export function signOut() {
  set({ session: null });
  void secret.remove();
}

/** Removes the customer from this phone: details, address, car, cart, favourites, dislikes and order history. */
export function forgetCustomer() {
  signOut();
  set({ customer: { name: "", phone: "" }, address: null, place: null, cart: [], favourites: [], dislikes: [], car: { on: false, model: "", plate: "" }, orders: [] });
  void AsyncStorage.multiRemove([CUSTOMER, ADDRESS, ORDERS, LAST_ORDER, FAVOURITES, DISLIKES, CAR]);
}

export const choosePlace = (place: Place) => set({ place });
export const addressText = (a: Address) => [a.street, /^[\d٠-٩]+$/.test(a.building) ? `منزل ${a.building}` : a.building, a.unit, a.landmark].filter(Boolean).join("، ");

export function saveAddress(address: Address) {
  set({ address });
  void AsyncStorage.setItem(ADDRESS, JSON.stringify(address));
}

export const cartTotal = (cart: CartLine[]) => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);

export const sar = (halalas: number) => `${(halalas / 100).toFixed(2).replace(/\.00$/, "")}\u00A0ر.س`;
