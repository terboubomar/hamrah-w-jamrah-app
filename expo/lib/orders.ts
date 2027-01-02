import type { CustomerOrder, Menu, MenuItem } from "./api";

/** What an order needs to be placed again. Orders from another phone have choice names only. */
export type SavedLine = { itemId?: string; name: string; choiceIds?: string[]; choiceNames: string[]; note?: string; quantity: number };
export type SavedOrder = {
  token: string;
  placedAt: number;
  lines: SavedLine[] | null;
  address?: string;
  /** The branch brings it out to the customer's car. */
  toCar?: boolean;
  /** What the branch last said about it. */
  seen: CustomerOrder | null;
};

const HOUR = 3_600_000;

/** Nothing about this order can change any more. */
export const isFinished = (o: CustomerOrder) => o.paymentExpired || o.status === "collected" || (o.status === "rejected" && o.paymentStatus === "refunded");
export const isSettled = (order: SavedOrder) => order.seen !== null && isFinished(order.seen);

/** Still on its way to the customer. An order the cashier forgot to close stops counting after half a day. */
export const isActive = ({ seen, placedAt }: SavedOrder) =>
  seen !== null && !isFinished(seen) && seen.status !== "rejected" && Date.now() - placedAt < 12 * HOUR;

/** Paid at some point, so it belongs in the history. */
export const isPast = (order: SavedOrder) => order.seen !== null && order.seen.paymentStatus !== "pending" && !isActive(order);

export const linesOf = (order: SavedOrder): SavedLine[] =>
  order.lines ?? order.seen?.items.map((i) => ({ itemId: i.item_id, name: i.name, choiceNames: i.choices, note: i.note, quantity: i.quantity })) ?? [];

/** Finds a past line on today's menu. Null when the item or one of its choices is gone, or it now needs a new choice. */
export function resolveLine(line: SavedLine, menu: Menu): { item: MenuItem; choiceIds: string[] } | null {
  const item = menu.items.find((i) => (line.itemId ? i.id === line.itemId : i.name === line.name));
  if (!item) return null;
  // Receipts list choices option by option, and two options may use the same names, so names are taken in that order.
  const names = [...line.choiceNames];
  const choiceIds: string[] = [];
  for (const option of item.options) {
    const picked = line.choiceIds ? option.choices.filter((choice) => line.choiceIds?.includes(`${option.id}:${choice.id}`)) : [];
    while (!line.choiceIds && picked.length < option.max) {
      const next = option.choices.find((choice) => choice.name === names[0] && !picked.includes(choice));
      if (!next) break;
      picked.push(next);
      names.shift();
    }
    if (picked.length < option.min || picked.length > option.max) return null;
    choiceIds.push(...picked.map((choice) => `${option.id}:${choice.id}`));
  }
  return choiceIds.length === line.choiceNames.length ? { item, choiceIds } : null;
}

/** The customer's own recent picks that the branch still sells, newest first. */
export function recentPicks(orders: SavedOrder[], menu: Menu, most = 8) {
  const picks = new Map<string, { item: MenuItem; choiceIds: string[]; choiceNames: string[] }>();
  for (const order of orders) {
    if (!order.seen || order.seen.paymentStatus === "pending") continue;
    for (const line of linesOf(order)) {
      const found = resolveLine(line, menu);
      const key = found && [found.item.id, ...[...found.choiceIds].sort()].join("|");
      if (key && !picks.has(key)) picks.set(key, { ...found, choiceNames: line.choiceNames });
      if (picks.size === most) return [...picks].map(([key, pick]) => ({ key, ...pick }));
    }
  }
  return [...picks].map(([key, pick]) => ({ key, ...pick }));
}

// shortcut: matched by section name, so renaming one on the menu hides its shelf; mark sections in the database when the cashier can edit the menu.
export const OFFERS = ["عروضنا"];
export const SIDES = ["المقبلات", "المشروبات"];

/** The items of the named menu sections, as they come with nothing chosen. */
export function sectionPicks(menu: Menu | null, names: string[]) {
  const ids = menu?.categories.filter((category) => names.includes(category.name)).map((category) => category.id) ?? [];
  return menu?.items.filter((item) => ids.includes(item.category_id)).map((item) => ({ key: item.id, item, choiceIds: [], choiceNames: [] })) ?? [];
}

// shortcut: matched by name like the sections above; an item renamed on the menu leaves the list until its name is changed here.
const MEAL_WITH = ["الساندوتشات", "المشاوى"];
const MEAL_ADDS = ["بطاطس", "مشروب غازي", "ثومية"];

/** What turns this item into a meal, each at its own menu price. Empty for offers, plates and sides. */
export function mealAdds(menu: Menu | null, item: MenuItem) {
  const section = menu?.categories.find((category) => category.id === item.category_id);
  if (!section || !MEAL_WITH.includes(section.name)) return [];
  return MEAL_ADDS.flatMap((name) => menu?.items.find((i) => i.name === name && i.options.every((o) => o.min === 0)) ?? []);
}

// shortcut: read from the item's own description, so a part the menu does not mention is not offered; list them in the database when the cashier can edit the menu.
const PLATES = "صحن الشاورما العربى";
const PARTS = ["ثوم", "ثوم حار", "طحينة", "خس", "طماطم", "بصل", "بقدونس", "مخلل", "حمص", "بطاطس"];

/** What the customer can leave out. An offer's parts are those of the sandwiches picked in it or named in its description. Empty for sides and drinks. */
export function removable(menu: Menu | null, item: MenuItem, choiceIds: string[] = []) {
  const section = (of: MenuItem) => menu?.categories.find((category) => category.id === of.category_id)?.name ?? "";
  const own = partsIn(item);
  if (!OFFERS.includes(section(item))) return [...MEAL_WITH, PLATES].includes(section(item)) ? own : [];
  const picked = item.options.flatMap((o) => o.choices.filter((ch) => choiceIds.includes(`${o.id}:${ch.id}`)).map((ch) => ch.name));
  const inside = menu?.items.filter((i) => MEAL_WITH.includes(section(i)) && (picked.includes(i.name) || item.description?.includes(i.name))) ?? [];
  // What the offer itself names is a side of its own, such as the box of hummus, and not a part of a sandwich.
  return PARTS.filter((part) => !own.includes(part) && inside.some((i) => partsIn(i).includes(part)));
}

function partsIn(item: MenuItem) {
  const words = (item.description ?? "").split(/[^\u0621-\u064A]+/).map((word) => word.replace(/ه$/, "ة").replace(/^و?(ال)?/, ""));
  return PARTS.filter((part) => ` ${words.join(" ")} `.includes(` ${part} `));
}

const WITHOUT = "بدون ";
/** The item's note as the kitchen reads it: what to leave out, then the customer's own words. */
export const joinNote = (without: string[], text: string) =>
  [without.map((part) => WITHOUT + part).join(" و"), text.trim()].filter(Boolean).join(". ").slice(0, 140);

/** Undoes `joinNote`. A note that leaves out something else stays the customer's own words. */
export function splitNote(note: string, parts: string[]) {
  const [first, ...rest] = note.split(". ");
  const without = first.split(` و${WITHOUT}`).map((part, i) => (i ? part : part.startsWith(WITHOUT) ? part.slice(WITHOUT.length) : ""));
  return without.every((part) => parts.includes(part)) ? { without, text: rest.join(". ") } : { without: [], text: note };
}

/** Starts the order's note when the branch should bring it out. The cashier screen looks for the same words. */
export const TO_CAR = "استلام من السيارة: ";
export type Car = { on: boolean; model: string; plate: string };
export const carNote = (car: Car) => `${TO_CAR}${car.model}، لوحة ${car.plate}`;

export const clock = (time: string | number) => new Date(time).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit" });

/** "اليوم", "أمس" or the date, in the Gregorian calendar the receipts use. */
export function day(time: number) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (time >= midnight) return "اليوم";
  if (time >= midnight - 24 * HOUR) return "أمس";
  const sameYear = new Date(time).getFullYear() === new Date().getFullYear();
  return new Date(time).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", ...(sameYear ? {} : { year: "numeric" }) });
}

export const steps = (o: CustomerOrder) => {
  const delivery = o.fulfilment === "delivery";
  return [
    { key: "new", label: "وصل طلبك للفرع" },
    { key: "accepted", label: "قيد التحضير" },
    { key: "ready", label: delivery ? "جاهز وينتظر المندوب" : "جاهز للاستلام" },
    { key: "collected", label: delivery ? "مع المندوب" : "تم الاستلام" },
  ] as const;
};
/** How many of the four steps are behind the customer, minus one. -1 before payment and after a refusal. */
export const reached = (o: CustomerOrder) => (o.paymentStatus === "pending" ? -1 : { new: 0, accepted: 1, ready: 2, collected: 3, rejected: -1 }[o.status]);

export function describe(o: CustomerOrder): { title: string; detail?: string } {
  if (o.paymentExpired) return { title: "انتهت مهلة الدفع", detail: "لم يُخصم أي مبلغ." };
  if (o.paymentStatus === "pending") return { title: "بانتظار الدفع", detail: "يصل طلبك للفرع بعد إتمام الدفع." };
  switch (o.status) {
    case "new":
      return { title: "وصل طلبك للفرع", detail: "بانتظار تأكيد الفرع." };
    case "accepted":
      return { title: "طلبك قيد التحضير", detail: "نخبرك فور جاهزيته." };
    case "ready":
      return o.fulfilment === "delivery" ? { title: "طلبك جاهز", detail: "بانتظار المندوب." } : { title: "طلبك جاهز", detail: `أعطِ الكاشير رقم الطلب ${o.orderNo}${o.payAtPickup ? " وادفع عند الاستلام" : ""}.` };
    case "collected":
      return o.fulfilment === "delivery" ? { title: "طلبك مع المندوب", detail: "في الطريق إليك. بالعافية!" } : { title: "بالعافية!", detail: "شكرًا لطلبك من حمرة وجمرة." };
    case "rejected":
      return {
        title: "اعتذر الفرع عن طلبك",
        detail: `${o.rejectReason ? `السبب: ${o.rejectReason}. ` : ""}${o.payAtPickup ? "" : o.paymentStatus === "refunded" ? "أُعيد المبلغ إلى وسيلة الدفع." : "سنعيد المبلغ إلى وسيلة الدفع."}`,
      };
  }
}

/** What a customer should know about the branch before ordering. Null on an ordinary day. */
export function branchNotice({ is_open, reopens_at, busy_minutes }: Menu["settings"]): string | null {
  if (is_open) return busy_minutes ? `الفرع مزدحم الآن. يستغرق التحضير نحو ${busy_minutes} دقيقة.` : null;
  const back = reopens_at ? new Date(Date.parse(reopens_at) + 3 * 3_600_000) : null; // Riyadh, all year
  if (!back || Number.isNaN(back.getTime())) return "الفرع لا يستقبل الطلبات الآن. يمكنك تصفح القائمة.";
  const hour = back.getUTCHours();
  const time = `${hour % 12 || 12}:${String(back.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "صباحًا" : "مساءً"}`;
  return `الفرع لا يستقبل الطلبات الآن، ويعود الساعة ${time}. يمكنك تصفح القائمة.`;
}
