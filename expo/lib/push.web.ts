import { saveOffers } from "./store";

// The browser preview has no app notifications.
export function startPush() {}

export async function setOffers(on: boolean) {
  saveOffers(on);
  return true;
}

export function useOrderUpdates(_pushId: string | null | undefined): { on: boolean; ask: (() => Promise<void>) | null } {
  return { on: false, ask: null };
}
