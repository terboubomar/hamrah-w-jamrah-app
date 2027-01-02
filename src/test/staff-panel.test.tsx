import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { Cashier } from "@/components/cashier";
import { APPEARANCE_SCRIPT, clearFailures, unsavedWork } from "@/hooks/use-panel";
import { ring } from "@/lib/alarm";
import type { Role } from "@/lib/admin";

// A made-up branch. Nothing here reaches the database, the payment company or a real customer.
const server = vi.hoisted(() => ({
  role: "admin" as Role,
  orders: [] as Record<string, unknown>[],
  held: [] as Record<string, unknown>[],
  holdFails: false,
  calls: [] as string[],
  live: () => {},
  link: (_status: string) => {},
  settings: {} as Record<string, unknown>,
  moved: [] as Record<string, unknown>[],
  moveFails: "",
  branch: [] as Record<string, unknown>[],
  branchFails: "",
  /** The width of the page beside the menu. */
  width: 0,
  take: null as null | (() => void),
  /** The database knows the reports. */
  reports: false,
  reportsAsked: 0,
}));

vi.mock("@/lib/alarm", () => ({ enableSound: async () => true, ring: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (run: unknown) => run }));

vi.mock("@/integrations/supabase/client", () => {
  const user = { id: "u", email: "staff@example.com", app_metadata: { name: "موظف تجريبي" } };
  const from = (table: string) => {
    const asked: Record<string, unknown> = {};
    const list = () =>
      asked["held"] ? server.held : asked["payment_status"] === "pending" ? [] : server.orders;
    const query: Record<string, unknown> = {
      eq: (key: string, value: unknown) => ((asked[key] = value), query),
      in: (key: string) => ((asked["held"] = key === "payment_id"), query),
      maybeSingle: async () => ({
        data: server.orders.find((o) => o["id"] === asked["id"]) ?? null,
        error: null,
      }),
      single: async () => ({
        data: table === "store_settings" ? { ...server.settings } : null,
        error: null,
      }),
      then: (done: (value: unknown) => unknown) =>
        Promise.resolve({
          data: asked["customer_phone"] || table === "order_events" ? [] : [...list()],
          count: 0,
          error: null,
        }).then(done),
    };
    for (const step of ["select", "or", "neq", "not", "gte", "order", "limit"])
      query[step] = () => query;
    return query;
  };
  const channel = {
    on: (_type: string, _filter: unknown, run: () => void) => ((server.live = run), channel),
    subscribe: (run: (status: string) => void) => ((server.link = run), run("SUBSCRIBED"), channel),
  };
  return {
    supabase: {
      from,
      channel: () => channel,
      removeChannel: () => {},
      auth: {
        getSession: async () => ({ data: { session: { user } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => server.calls.push("signOut"),
      },
    },
  };
});

const item = {
  id: "i1",
  category_id: "c1",
  name: "شاورما تجريبية",
  description: "خبز ودجاج",
  price: 1100,
  calories: 265,
  image_url: null,
  options: [],
  is_active: true,
  stopped: false,
};
const categories = [{ id: "c1", name: "الساندوتشات", is_active: true }];

vi.mock("@/lib/cashier.functions", () => ({
  checkStaff: async () => ({ role: server.role }),
  confirmRecentPaymentsFn: async () => ({ paid: 0, now: Date.now() }),
  setBranchFn: async ({ data }: { data: Record<string, unknown> }) => {
    server.branch.push(data);
    if (server.branchFails) throw new Error(server.branchFails);
    return { ok: true };
  },
  retryRefundFn: async () => ({ refunded: true }),
  moveOrderFn: async ({ data }: { data: Record<string, unknown> }) => {
    server.moved.push(data);
    if (server.moveFails) throw new Error(server.moveFails);
    return { refunded: true };
  },
  setStoreOpenFn: async () => ({ ok: true }),
  textLinkFn: async () => "sent",
  createOrderFn: async () => {
    server.calls.push("create");
    return { ok: true, orderNo: 1100, sms: "off", paymentUrl: null };
  },
  callMenuFn: async () => ({
    settings: { is_open: true, delivery_enabled: true, delivery_fee: 1400 },
    categories,
    items: [item],
    paymentReady: true,
    signIn: false,
  }),
  holdOrderFn: async () => {
    server.calls.push("hold");
    return server.holdFails ? { ok: false, reason: "store_closed" } : { ok: true };
  },
  takeHeldOrderFn: async () => {
    server.calls.push("take");
    if (server.take) await new Promise<void>((done) => (server.take = done));
    server.held = [];
    return {
      name: "عميل معلّق",
      phone: "0500000002",
      fulfilment: "pickup",
      address: "",
      note: "",
      pay: "link",
      items: [{ item_id: "i1", name: item.name, quantity: 2, choices: [], total: 2200 }],
    };
  },
}));
vi.mock("@/lib/reports.functions", () => ({
  reportsReadyFn: async () => {
    server.reportsAsked++;
    return server.reports;
  },
  overviewFn: async () => new Promise(() => {}),
}));
vi.mock("@/lib/admin.functions", () => ({
  fullMenuFn: async () => ({ categories, items: [item] }),
  dashboardFn: async () => new Promise(() => {}),
  ordersFn: async () => ({ orders: [], total: 0, pages: 0 }),
  customersFn: async () => ({ customers: [], total: 0 }),
  employeesFn: async () => ({
    me: "u",
    employees: [
      {
        id: "2",
        name: "كاشير تجريبي",
        email: "c@example.com",
        role: "cashier",
        lastSignIn: null,
      },
    ],
  }),
  updateItemFn: async () => ({ ok: true }),
  updateOperationsFn: async () => ({ ok: true }),
  updateDeliveryFn: async () => ({ ok: true }),
  setItemAvailableFn: async () => ({ ok: true }),
  setCategoryActiveFn: async () => ({ ok: true }),
  exportOrdersFn: async () => [],
  addEmployeeFn: async () => ({ ok: true }),
  updateEmployeeFn: async () => ({ ok: true }),
  removeEmployeeFn: async () => ({ ok: true }),
}));

const order = (id: string, order_no: number, status = "new") => ({
  id,
  order_no,
  customer_name: `عميل ${order_no}`,
  customer_phone: "0500000001",
  fulfilment: "pickup",
  note: null,
  items: [{ item_id: "i1", name: item.name, quantity: 1, choices: [], total: 1100 }],
  subtotal: 1100,
  delivery_fee: 0,
  total: 1100,
  status,
  payment_status: "paid",
  payment_id: "test",
  created_at: new Date().toISOString(),
  paid_at: new Date().toISOString(),
});

const sidebar = () => screen.getAllByRole("navigation", { name: "صفحات اللوحة" })[0]!;
const phoneBar = () => screen.getAllByRole("navigation", { name: "صفحات اللوحة" })[1]!;
const names = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .map((link) => link.textContent?.replace(/\d+|جديد/g, ""));
const goTo = (name: string) =>
  fireEvent.click(within(sidebar()).getByRole("link", { name: new RegExp(`^${name}`) }));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const title = (name: string) => screen.findByRole("heading", { level: 1, name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** True when the browser would ask before closing the tab. */
const asksToClose = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));

async function open(role: Role = "admin", at = "") {
  server.role = role;
  window.history.replaceState(null, "", `/${at}`);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { networkMode: "always" } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <Cashier />
    </QueryClientProvider>,
  );
  await screen.findAllByRole("navigation", { name: "صفحات اللوحة" });
  return view;
}
async function startOrder() {
  press("طلب هاتفي جديد");
  await screen.findByLabelText("جوال العميل");
}
async function fullOrder() {
  await startOrder();
  type("جوال العميل", "0500000009");
  type("اسم العميل", "عميل جديد");
  press(new RegExp(`^إضافة ${item.name}`));
  await screen.findByRole("button", { name: `تعديل ${item.name}` });
}
async function resumeHeld() {
  server.held = [
    {
      id: "h1",
      customer_name: "عميل معلّق",
      items: [{ name: item.name, quantity: 2 }],
      total: 2200,
      created_at: new Date().toISOString(),
    },
  ];
  await startOrder();
  fireEvent.click(screen.getByRole("radio", { name: /^المعلّقة/ }));
  fireEvent.click(await screen.findByRole("button", { name: "متابعة طلب عميل معلّق" }));
}

const matchMedia = window.matchMedia;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private run: () => void) {}
      observe(element: Element) {
        if (element.id === "main") this.run();
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => server.width);
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Object.assign(server, {
    orders: [order("1", 1042)],
    held: [],
    holdFails: false,
    calls: [],
    take: null,
    settings: { is_open: true, delivery_enabled: true, delivery_fee: 1400 },
    moved: [],
    moveFails: "",
    branch: [],
    branchFails: "",
    width: 0,
  });
  clearFailures();
  vi.mocked(ring).mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.matchMedia = matchMedia;
  onlineManager.setOnline(true);
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.className = "";
  expect(unsavedWork()).toEqual([]);
});

describe("navigation", () => {
  test.each([
    ["admin", ["الرئيسية", "الطلبات", "المنتجات", "السجل", "العملاء", "الموظفون", "الإعدادات"]],
    ["cashier", ["الطلبات", "المنتجات"]],
    ["agent", ["الطلبات", "المنتجات", "السجل"]],
  ] as const)("%s sees only their own pages", async (role, expected) => {
    await open(role);
    expect(names(sidebar())).toEqual(expected);
  });

  test("a cashier who types the employees address stays on the orders", async () => {
    await open("cashier", "#employees");
    await title("الطلبات");
    expect(screen.queryByText("لكل موظف حسابه، وصلاحيته تحدد ما يراه.")).toBeNull();
  });

  test("the sidebar closes, opens, and stays that way after a reload", async () => {
    const first = await open();
    press("توسيع القائمة");
    expect(screen.getByRole("button", { name: "تصغير القائمة" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    first.unmount();
    await open();
    press("تصغير القائمة");
    expect(screen.getByRole("button", { name: "توسيع القائمة" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  test("the phone bar keeps five places, and «المزيد» opens the rest", async () => {
    await open();
    expect(names(phoneBar())).toHaveLength(4);
    fireEvent.click(within(phoneBar()).getByRole("button", { name: "المزيد" }));
    const sheet = await screen.findByRole("dialog", { name: "المزيد" });
    expect(names(sheet)).toEqual(["العملاء", "الموظفون", "الإعدادات"]);
    fireEvent.click(within(sheet).getByRole("link", { name: "العملاء" }));
    await title("العملاء");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(within(phoneBar()).getByRole("button", { name: "المزيد" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  test("the browser's back button returns to the last page and to the same order", async () => {
    await open();
    goTo("الطلبات");
    fireEvent.click(await screen.findByRole("link", { name: /1042/ }));
    await screen.findByRole("heading", { name: "طلب رقم 1042" });
    act(() => window.history.back());
    await waitFor(() => expect(screen.getByRole("link", { name: /1042/ })).toHaveFocus());
    act(() => window.history.back());
    await title("الرئيسية");
  });

  test.each([{ ctrlKey: true }, { metaKey: true }])("%o and K opens search", async (key) => {
    await open();
    fireEvent.keyDown(window, { code: "KeyK", ...key });
    const search = await screen.findByRole("dialog", { name: "بحث سريع" });
    fireEvent.click(within(search).getByText("المنتجات"));
    await title("المنتجات");
  });
});

describe("appearance and storage", () => {
  const pick = async (name: string) => {
    fireEvent.keyDown(screen.getByRole("button", { name: "حسابي" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name }));
  };
  const dark = () => document.documentElement.classList.contains("dark");

  test("a chosen appearance stays after a reload", async () => {
    const first = await open();
    await pick("داكن");
    await waitFor(() => expect(dark()).toBe(true));
    first.unmount();
    document.documentElement.className = "";
    new Function(APPEARANCE_SCRIPT)();
    expect(dark()).toBe(true);
    await open();
    expect(dark()).toBe(true);
  });

  test("with storage blocked the panel opens, follows the device and still obeys", async () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(window, "localStorage", "get").mockImplementation(blocked);
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(blocked);
    window.matchMedia = (query) => ({ ...matchMedia(query), matches: query.includes("dark") });
    expect(() =>
      new Function(APPEARANCE_SCRIPT.replaceAll("matchMedia", "window.matchMedia"))(),
    ).not.toThrow();
    expect(dark()).toBe(true);
    server.orders = [order("1", 1042, "accepted")];
    await open("admin", "#order=1");
    await screen.findByRole("heading", { name: "طلب رقم 1042" });
    await pick("فاتح");
    await waitFor(() => expect(dark()).toBe(false));
    press("توسيع القائمة");
    expect(screen.getByRole("button", { name: "تصغير القائمة" })).toBeInTheDocument();
  });

  test("a damaged saved value falls back to the device", async () => {
    localStorage.setItem("appearance", "purple");
    localStorage.setItem("menu", "purple");
    sessionStorage.setItem("prepared-1", "{broken");
    server.orders = [order("1", 1042, "accepted")];
    await open("admin", "#order=1");
    await screen.findByRole("heading", { name: "طلب رقم 1042" });
    expect(dark()).toBe(false);
  });
});

describe("an unfinished phone order", () => {
  const ask = async () => {
    press("العودة للطلبات");
    return within(await screen.findByRole("alertdialog", { name: "لديك طلب غير مكتمل" }));
  };

  test("an empty one closes without a question, and the keyboard is not lost", async () => {
    await open("agent");
    await startOrder();
    press("العودة للطلبات");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "طلب هاتفي جديد" })).toHaveFocus(),
    );
  });

  test("a sent one closes without a question", async () => {
    await open("agent");
    await fullOrder();
    press("إنشاء رابط الدفع");
    await screen.findByRole("heading", { name: "طلب رقم 1100" });
    press("العودة للطلبات");
    await title("الطلبات");
  });

  test("«متابعة التعديل» and Escape keep what was typed", async () => {
    await open("agent");
    await startOrder();
    // Only a note: still somebody's work.
    type("ملاحظة على الطلب (اختياري)", "بدون بصل");
    const question = await ask();
    // Nothing to hold yet: the branch needs an item, a number and a name.
    expect(question.queryByRole("button", { name: "تعليق الطلب" })).toBeNull();
    fireEvent.click(question.getByRole("button", { name: "متابعة التعديل" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await ask();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByLabelText("ملاحظة على الطلب (اختياري)")).toHaveValue("بدون بصل");
  });

  test("«تجاهل الطلب» leaves without sending anything", async () => {
    await open("agent");
    await fullOrder();
    fireEvent.click((await ask()).getByRole("button", { name: "تجاهل الطلب" }));
    await title("الطلبات");
    expect(server.calls).toEqual([]);
  });

  test("«تعليق الطلب» holds it, then leaves", async () => {
    await open("agent");
    await fullOrder();
    fireEvent.click((await ask()).getByRole("button", { name: "تعليق الطلب" }));
    await title("الطلبات");
    expect(server.calls).toEqual(["hold"]);
  });

  test("when holding fails the order and the question stay", async () => {
    server.holdFails = true;
    await open("agent");
    await fullOrder();
    const question = await ask();
    fireEvent.click(question.getByRole("button", { name: "تعليق الطلب" }));
    expect(await question.findByRole("alert")).toHaveTextContent("الفرع أوقف استقبال الطلبات.");
    fireEvent.click(question.getByRole("button", { name: "متابعة التعديل" }));
    await waitFor(() => expect(screen.getByLabelText("اسم العميل")).toHaveValue("عميل جديد"));
  });

  test("a resumed held order is never dropped without a question", async () => {
    await open("agent");
    await resumeHeld();
    await waitFor(() => expect(screen.getByLabelText("اسم العميل")).toHaveValue("عميل معلّق"));
    // Even emptied: the held list no longer has it.
    type("اسم العميل", "");
    type("جوال العميل", "");
    press(`إنقاص ${item.name}`);
    press(`حذف ${item.name}`);
    expect((await ask()).getByText(/إن تجاهلته يُحذف نهائيًا/)).toBeInTheDocument();
    press("متابعة التعديل");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    press("مسح الطلب");
    fireEvent.click(
      within(await screen.findByRole("alertdialog", { name: "حذف هذا الطلب؟" })).getByRole(
        "button",
        { name: "حذف الطلب" },
      ),
    );
    await waitFor(() => expect(unsavedWork()).toEqual([]));
  });

  test("there is no way out while a held order is on its way", async () => {
    server.take = () => {};
    await open("agent");
    await resumeHeld();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "العودة للطلبات" })).toBeDisabled(),
    );
    expect(asksToClose()).toBe(true);
    await waitFor(() => expect(server.calls).toEqual(["take"]));
    act(() => server.take?.());
    await waitFor(() => expect(screen.getByLabelText("اسم العميل")).toHaveValue("عميل معلّق"));
  });
});

describe("unsaved changes", () => {
  test("a hidden page still protects its work, and gives it back", async () => {
    await open("admin", "#orders");
    await startOrder();
    type("اسم العميل", "عميل جديد");
    goTo("المنتجات");
    await title("المنتجات");
    // Moving between pages keeps the order, so it does not ask.
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(asksToClose()).toBe(true);
    goTo("الطلبات");
    await waitFor(() => expect(screen.getByLabelText("اسم العميل")).toHaveValue("عميل جديد"));
  });

  test("signing out names everything that would be lost", async () => {
    await open("admin", "#orders");
    await startOrder();
    type("اسم العميل", "عميل جديد");

    goTo("الإعدادات");
    fireEvent.change(await screen.findByLabelText("رسوم التوصيل (ر.س)"), {
      target: { value: "20" },
    });

    goTo("المنتجات");
    fireEvent.click(await screen.findByRole("button", { name: `تعديل ${item.name}` }));
    fireEvent.input(await screen.findByLabelText("الوصف"), { target: { value: "وصف آخر" } });

    // The open form covers the menu, so the employee leaves with the browser's back button.
    act(() => window.history.back());
    await title("الإعدادات");
    goTo("الموظفون");
    fireEvent.click(await screen.findByRole("button", { name: "تعديل كاشير تجريبي" }));
    fireEvent.click(await screen.findByRole("radio", { name: /مدير/ }));
    act(() => window.history.back());
    await title("الإعدادات");

    press("تسجيل الخروج");
    const question = within(await screen.findByRole("alertdialog", { name: "تسجيل الخروج؟" }));
    expect(question.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "طلب هاتفي غير مكتمل",
      "إعدادات التوصيل",
      `تعديل: ${item.name}`,
      "تعديل: كاشير تجريبي",
    ]);
    fireEvent.click(question.getByRole("button", { name: "إلغاء" }));
    expect(server.calls).toEqual([]);
  });

  test("cancelling a sign-out from the account menu gives the keyboard back to it", async () => {
    await open("cashier");
    const account = screen.getByRole("button", { name: "حسابي" });
    account.focus();
    fireEvent.keyDown(account, { key: "Enter" });
    const choice = await screen.findByRole("menuitem", { name: "تسجيل الخروج" });
    choice.focus();
    fireEvent.click(choice);
    const question = within(await screen.findByRole("alertdialog", { name: "تسجيل الخروج؟" }));
    fireEvent.click(question.getByRole("button", { name: "إلغاء" }));
    await waitFor(() => expect(account).toHaveFocus());
  });

  test("signing out asks even with nothing to lose, and closing the tab does not", async () => {
    await open("cashier");
    expect(asksToClose()).toBe(false);
    press("تسجيل الخروج");
    const question = within(await screen.findByRole("alertdialog", { name: "تسجيل الخروج؟" }));
    expect(question.queryByRole("listitem")).toBeNull();
    fireEvent.click(question.getByRole("button", { name: "تسجيل الخروج" }));
    await waitFor(() => expect(server.calls).toEqual(["signOut"]));
  });
});

describe("live orders", () => {
  test("a new order is counted, announced and rings on any page", async () => {
    server.orders = [];
    await open("admin", "#orders");
    await startOrder();
    goTo("المنتجات");
    await title("المنتجات");
    expect(ring).not.toHaveBeenCalled();
    server.orders = [order("9", 1050)];
    act(() => server.live());
    await waitFor(() => expect(ring).toHaveBeenCalled());
    expect(document.title).toBe("(1) طلب جديد");
    expect(screen.getByText("طلبات جديدة تنتظر: 1")).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "التنبيهات، 1 تنتظرك" })).toBeInTheDocument();
  });

  test("the call center is not rung for the branch's orders", async () => {
    await open("agent");
    await screen.findByRole("link", { name: /1042/ });
    expect(ring).not.toHaveBeenCalled();
  });

  test("a lost connection is said at once, and the missed order arrives after it", async () => {
    await open("cashier");
    await screen.findByRole("link", { name: /1042/ });
    act(() => onlineManager.setOnline(false));
    expect(await screen.findByText(/لا يوجد اتصال بالإنترنت\. لن تصلك/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حالة الاتصال: غير متصل" })).toBeVisible();
    server.orders = [...server.orders, order("9", 1050)];
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByRole("link", { name: /1050/ })).toBeInTheDocument();
    expect(screen.queryByText(/لن تصلك/)).toBeNull();
  });
});

const ago = (seconds: number) => new Date(Date.now() - seconds * 1000).toISOString();
const row = (number: number) =>
  screen.queryByRole("link", { name: new RegExp(`^الطلب ${number}`) });
const inDetails = () => within(screen.getByRole("region", { name: "تفاصيل الطلب" }));
const modes = { branch_load: "normal", paused_until: null, branch_at: null, operations: {} };
/** jsdom does not follow a link by itself. */
const openOrder = (id: string) => act(() => void (window.location.hash = `order=${id}`));

describe("the order workspace", () => {
  beforeEach(() => {
    server.orders = [order("1", 1042), order("2", 1041, "accepted")];
  });

  test("a wide screen shows the queue and the open order together", async () => {
    server.width = 1100;
    await open("cashier");
    expect(await screen.findByText("اختر طلبًا لعرض التفاصيل")).toBeVisible();
    openOrder("1");
    expect(await inDetails().findByRole("heading", { name: "طلب رقم 1042" })).toBeVisible();
    expect(row(1041)).toBeVisible();
    expect(row(1042)).toHaveAttribute("aria-current", "true");
  });

  test("a narrow screen shows one at a time, and back returns to the list", async () => {
    server.width = 390;
    await open("cashier");
    await screen.findByText("عميل 1042");
    openOrder("1");
    await screen.findByRole("heading", { name: "طلب رقم 1042" });
    expect(row(1041)).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "رجوع" }));
    await waitFor(() => expect(row(1041)).toBeVisible());
  });

  test("a new order never takes the place of the open one", async () => {
    server.width = 1100;
    await open("cashier", "#order=2");
    await inDetails().findByRole("heading", { name: "طلب رقم 1041" });
    server.orders = [...server.orders, order("3", 1043)];
    act(() => server.live());
    await waitFor(() => expect(row(1043)).toBeVisible());
    expect(inDetails().getByRole("heading", { name: "طلب رقم 1041" })).toBeVisible();
  });

  test("an order finished on another device stays open, with its new state", async () => {
    server.width = 1100;
    await open("cashier", "#order=2");
    await inDetails().findByRole("button", { name: "الطلب جاهز" });
    server.orders = [
      order("1", 1042),
      { ...order("2", 1041, "collected"), accepted_at: ago(60), closed_at: ago(1) },
    ];
    act(() => server.live());
    expect(await inDetails().findByText("مكتمل")).toBeVisible();
    expect(inDetails().queryByRole("button", { name: "الطلب جاهز" })).toBeNull();
  });

  test("filters stay while another page is open, and one press clears them", async () => {
    await open("admin", "#orders");
    await screen.findByText("عميل 1042");
    type("رقم الطلب أو الجوال أو الاسم", "1041");
    expect(row(1042)).toBeNull();
    goTo("الإعدادات");
    await title("الإعدادات");
    goTo("الطلبات");
    await title("الطلبات");
    expect(row(1042)).toBeNull();
    press("إظهار كل الطلبات");
    expect(row(1042)).toBeVisible();
  });

  test("the arrows walk the queue and Escape closes the order", async () => {
    server.width = 1100;
    await open("cashier", "#order=1");
    await inDetails().findByRole("heading", { name: "طلب رقم 1042" });
    row(1042)!.focus();
    fireEvent.keyDown(row(1042)!, { key: "ArrowDown" });
    expect(row(1041)).toHaveFocus();
    // In a field the key belongs to the field.
    fireEvent.keyDown(screen.getByLabelText("رقم الطلب أو الجوال أو الاسم"), { key: "Escape" });
    expect(window.location.hash).toBe("#order=1");
    fireEvent.keyDown(row(1041)!, { key: "Escape" });
    expect(await screen.findByText("اختر طلبًا لعرض التفاصيل")).toBeVisible();
  });

  test("the line between the panes moves with the keyboard and is remembered", async () => {
    server.width = 1100;
    const first = await open("cashier");
    fireEvent.keyDown(await screen.findByRole("separator"), { key: "ArrowLeft" });
    expect(screen.getByRole("separator")).toHaveAttribute("aria-valuenow", "46");
    first.unmount();
    await open("cashier");
    expect(await screen.findByRole("separator")).toHaveAttribute("aria-valuenow", "46");
  });
});

describe("timers", () => {
  test("a late order says so, and catches up after the device slept", async () => {
    server.orders = [{ ...order("2", 1041, "accepted"), paid_at: ago(400), accepted_at: ago(300) }];
    await open("cashier");
    expect(await screen.findByText(/^0(4:59|5:0\d)$/)).toBeVisible();
    const slept = Date.now() + 8 * 60_000;
    vi.spyOn(Date, "now").mockImplementation(() => slept);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByText(/^1(2:59|3:0\d)$/)).toBeVisible();
    expect(document.querySelector("[data-health=late]")).toHaveTextContent("متأخر");
  });
});

describe("money and two devices", () => {
  const unpaid = { ...order("4", 1039, "ready"), payment_id: "at_pickup", ready_at: ago(30) };

  test("cash is recorded only after a second, clear yes", async () => {
    server.orders = [unpaid];
    await open("cashier", "#order=4");
    expect(await screen.findByText(/يجب تحصيل المبلغ عند الاستلام/)).toHaveTextContent("11 ر.س");
    press("تأكيد الاستلام والتحصيل");
    expect(server.moved).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: "نعم، استلمت المبلغ" }));
    await waitFor(() => expect(server.moved).toEqual([{ id: "4", to: "collected" }]));
  });

  test("the second device hears that the first was faster", async () => {
    server.moveFails = "order_changed";
    await open("cashier");
    fireEvent.click(await screen.findByRole("button", { name: "قبول الطلب" }));
    expect(await screen.findByText("تم تحديث الطلب من جهاز آخر")).toBeInTheDocument();
  });

  test("any other failure is said, and kept behind the bell", async () => {
    server.moveFails = "no answer";
    await open("cashier");
    fireEvent.click(await screen.findByRole("button", { name: "قبول الطلب" }));
    expect(await screen.findByText(/لم يُحفظ التغيير/)).toBeInTheDocument();
    press(/^التنبيهات، 2/);
    expect(
      await within(await screen.findByRole("dialog", { name: "التنبيهات" })).findByText(
        /لم يُحفظ التغيير/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "قبول الطلب", hidden: true })).toBeEnabled();
  });

  test("the call center reads an order but cannot move it", async () => {
    server.orders = [unpaid];
    server.width = 1100;
    await open("agent", "#order=4");
    await inDetails().findByRole("heading", { name: "طلب رقم 1039" });
    for (const name of ["تأكيد الاستلام والتحصيل", "إلغاء الطلب"])
      expect(screen.queryByRole("button", { name })).toBeNull();
  });
});

describe("the branch state", () => {
  test("only open and closed while the database has no more", async () => {
    await open("admin", "#settings");
    await screen.findByText("رسوم التوصيل (ر.س)");
    expect(screen.queryByRole("button", { name: /الفرع:/ })).toBeNull();
    expect(screen.queryByText("إعدادات التشغيل")).toBeNull();
    expect(screen.getByText("نستقبل")).toBeVisible();
  });

  test("a pause needs a reason, and sends what this screen saw", async () => {
    server.settings = { ...server.settings, ...modes, branch_at: "2027-01-02T10:00:00+00:00" };
    await open("cashier");
    fireEvent.click(await screen.findByRole("button", { name: /الفرع:/ }));
    fireEvent.click(await screen.findByRole("radio", { name: "متوقف مؤقتًا" }));
    fireEvent.click(screen.getByRole("radio", { name: "15 دقيقة" }));
    press("إيقاف الاستقبال");
    expect(await screen.findByText("اختر سبب الإيقاف أو اكتبه.")).toBeVisible();
    expect(server.branch).toEqual([]);
    fireEvent.click(screen.getByRole("radio", { name: "صيانة" }));
    press("إيقاف الاستقبال");
    await waitFor(() =>
      expect(server.branch).toEqual([
        { mode: "paused", minutes: 15, reason: "صيانة", seen: "2027-01-02T10:00:00+00:00" },
      ]),
    );
  });

  test("another device's decision is not overwritten", async () => {
    server.settings = { ...server.settings, ...modes };
    server.branchFails = "branch_changed";
    await open("cashier");
    fireEvent.click(await screen.findByRole("button", { name: /الفرع:/ }));
    fireEvent.click(await screen.findByRole("radio", { name: "مزدحم" }));
    press("تطبيق");
    expect(await screen.findByText(/تم تغيير حالة الفرع من جهاز آخر/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "إغلاق" })[0]!);
  });

  test("limits out of order cannot be saved", async () => {
    server.settings = { ...server.settings, ...modes };
    await open("admin", "#settings");
    const target = await screen.findByRole("textbox", { name: "وقت التحضير المتوقع الهدف" });
    fireEvent.change(target, { target: { value: "-4" } });
    expect(screen.getByText(/اكتب أرقامًا تزيد من الهدف/)).toBeVisible();
    fireEvent.change(target, { target: { value: "١٠" } });
    expect(screen.queryByText(/اكتب أرقامًا تزيد من الهدف/)).toBeNull();
  });
});

describe("the live link", () => {
  test("says when live updates stop, and reads again what it missed", async () => {
    await open("cashier");
    await screen.findByText("عميل 1042");
    act(() => server.link("CHANNEL_ERROR"));
    expect(screen.getByRole("button", { name: "حالة الاتصال: جارٍ إعادة الاتصال" })).toBeVisible();
    server.orders = [...server.orders, order("9", 1050)];
    act(() => server.link("SUBSCRIBED"));
    expect(await screen.findByText("عميل 1050")).toBeVisible();
  });
});

describe("reports and payments", () => {
  const links = () => screen.queryAllByRole("link", { name: /^(التقارير|المدفوعات)$/ });
  beforeEach(() => {
    server.reports = false;
    server.reportsAsked = 0;
  });

  it("are for admins only", async () => {
    server.reports = true;
    for (const role of ["cashier", "agent"] as Role[]) {
      const { unmount } = await open(role, "#payments");
      expect(links()).toHaveLength(0);
      unmount();
    }
    expect(server.reportsAsked).toBe(0);
    await open("admin");
    await waitFor(() => expect(links().length).toBeGreaterThanOrEqual(2));
  });

  it("stay closed until the database knows them", async () => {
    await open("admin", "#payments");
    await waitFor(() => expect(server.reportsAsked).toBe(1));
    expect(links()).toHaveLength(0);
  });
});
