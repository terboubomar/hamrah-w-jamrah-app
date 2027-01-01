import { Search, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { stateName, type Sale } from "@/lib/admin";
import { latinDigits } from "@/lib/orders";

type Page = { value: string; name: string; icon: LucideIcon };

/** Opens an order or a page from anywhere. Ctrl+K or ⌘K on a keyboard. */
export function QuickSearch({
  pages,
  orders,
  goTo,
  searchLog,
}: {
  pages: Page[];
  orders: Omit<Sale, "note" | "items">[];
  goTo: (page: string) => void;
  /** Only for staff who can open the log. */
  searchLog?: (number: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The key's place, not its letter, so it also works with an Arabic keyboard.
      if (event.code !== "KeyK" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setTyped("");
      setOpen((was) => !was);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choose = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  const number = typed.replace(/[\s+-]/g, "");
  const inLog = searchLog && /^\d+$/.test(number) ? searchLog : null;

  return (
    <>
      <Button
        variant="ghost"
        aria-label="بحث سريع"
        title="بحث سريع"
        aria-keyshortcuts="Control+K Meta+K"
        className="size-11 p-0 text-muted-foreground md:w-64 md:justify-start md:bg-muted md:px-3"
        onClick={() => {
          setTyped("");
          setOpen(true);
        }}
      >
        <Search aria-hidden className="size-5" />
        <span className="hidden md:inline">ابحث عن طلب أو صفحة</span>
        <kbd dir="ltr" className="ms-auto hidden font-sans text-xs lg:inline">
          Ctrl K
        </kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          dir="rtl"
          className="top-4 translate-y-0 overflow-hidden bg-card p-0 sm:top-24 [&>button]:left-4 [&>button]:right-auto"
        >
          <DialogTitle className="sr-only">بحث سريع</DialogTitle>
          <DialogDescription className="sr-only">
            اكتب رقم الطلب أو اسم العميل أو جواله أو اسم الصفحة.
          </DialogDescription>
          {/* Plain matching: the default also finds the digits of 1041 scattered over other orders. */}
          <Command loop filter={(text, search) => (text.includes(search.trim()) ? 1 : 0)}>
            <CommandInput
              value={typed}
              onValueChange={(text) => setTyped(latinDigits(text))}
              placeholder="رقم الطلب أو العميل أو الصفحة"
              className="h-12 pe-10 text-base"
            />
            <CommandList className="max-h-[60vh]">
              {!inLog && <CommandEmpty>لا توجد نتيجة. جرّب رقم الطلب.</CommandEmpty>}
              {orders.length > 0 && (
                <CommandGroup heading="الطلبات المفتوحة">
                  {orders.map((o) => (
                    <CommandItem
                      key={o.id}
                      value={`${o.order_no} ${o.customer_name} ${o.customer_phone}`}
                      className="min-h-11 gap-3 text-base"
                      onSelect={choose(() => (window.location.hash = `order=${o.id}`))}
                    >
                      <span className="font-bold tabular-nums">{o.order_no}</span>
                      <span className="min-w-0 flex-1 truncate">{o.customer_name}</span>
                      <span className="text-sm text-muted-foreground">{stateName(o)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {inLog && (
                <CommandGroup heading="كل الطلبات" forceMount>
                  <CommandItem
                    forceMount
                    value="log-search"
                    className="min-h-11 gap-3 text-base"
                    onSelect={choose(() => inLog(number))}
                  >
                    <Search aria-hidden className="!size-5" />
                    <span>
                      ابحث في السجل عن <bdi className="font-bold tabular-nums">{number}</bdi>
                    </span>
                  </CommandItem>
                </CommandGroup>
              )}
              <CommandGroup heading="الصفحات">
                {pages.map(({ value, name, icon: Icon }) => (
                  <CommandItem
                    key={value}
                    value={name}
                    className="min-h-11 gap-3 text-base"
                    onSelect={choose(() => goTo(value))}
                  >
                    <Icon aria-hidden className="!size-5" />
                    {name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
