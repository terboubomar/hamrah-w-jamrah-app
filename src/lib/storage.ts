// A browser can refuse storage (private window, blocked cookies, full disk). Then the value
// lasts until the page is closed. Customer and order details
// are never saved here.
const memory = new Map<string, string>();

type Area = "localStorage" | "sessionStorage";

export function stored(key: string, area: Area = "localStorage"): string | null {
  try {
    return memory.get(key) ?? window[area].getItem(key);
  } catch {
    return null;
  }
}

export function store(key: string, value: string, area: Area = "localStorage") {
  try {
    window[area].setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}
