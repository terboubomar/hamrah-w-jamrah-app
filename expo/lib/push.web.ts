// The browser preview has no app notifications.
export function startPush() {}

export function useOrderUpdates(_pushId: string | null | undefined): { on: boolean; ask: (() => Promise<void>) | null } {
  return { on: false, ask: null };
}
