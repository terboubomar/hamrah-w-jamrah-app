import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, View, type TextInputProps } from "react-native";

import { Icon } from "@/components/icon";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { placeOrder } from "@/lib/api";
import { pinLink } from "@/lib/branches";
import { cartTotal, loadMenu, sar, saveCustomer, saveOrder, setQuantity, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

// Same rule as the server: Saudi mobile, Arabic or Western digits, with or without +966.
const validPhone = (value: string) =>
  /^(00966|966|0)?5\d{8}$/.test(value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, ""));

export default function CartScreen() {
  const router = useRouter();
  const menu = useMenu();
  const c = useThemeColors();
  const { cart, customer, branch, service, address } = useStore();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [note, setNote] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Same cart and details keep the same id, so a repeated tap or a retry cannot create a second order.
  const request = useRef({ id: "", content: "" });

  if (cart.length === 0)
    return (
      <Screen title="السلة">
        <View className="items-center gap-4 py-12">
          <Text variant="subtitle">سلتك فارغة</Text>
          <Button onPress={() => router.dismissTo("/menu")}>تصفح القائمة</Button>
        </View>
      </Screen>
    );

  const deliveryOn = menu?.settings.delivery_enabled ?? false;
  const delivery = deliveryOn && service === "delivery";
  const fee = delivery ? (menu?.settings.delivery_fee ?? 0) : 0;
  const total = cartTotal(cart) + fee;
  const nameError = name.trim() ? null : "اكتب اسمك.";
  const phoneError = validPhone(phone) ? null : "اكتب رقم جوال سعودي يبدأ بـ 05.";
  const closed = menu ? !menu.settings.is_open : false;
  const unpayable = menu ? !menu.paymentReady : false;

  async function submit() {
    setShowErrors(true);
    setError(null);
    if (nameError || phoneError || busy) return;
    if (delivery && !address) return router.push("/address");
    setBusy(true);
    const order = {
      name: name.trim(),
      phone,
      fulfilment: delivery ? ("delivery" as const) : ("pickup" as const),
      // The driver opens the link; the cashier reads the words.
      address: delivery && address ? [address.details, address.place && pinLink(address.place)].filter(Boolean).join("\n") : undefined,
      note: note.trim() || undefined,
      items: cart.map((l) => ({ itemId: l.itemId, quantity: l.quantity, choiceIds: l.choiceIds })),
    };
    const content = JSON.stringify(order);
    if (request.current.content !== content) request.current = { id: randomUUID(), content };
    try {
      const placed = await placeOrder({ requestId: request.current.id, ...order });
      saveCustomer({ name: order.name, phone });
      saveOrder(placed.token);
      router.push({ pathname: "/order/[token]", params: { token: placed.token, pay: "1" } });
    } catch (failed) {
      setError((failed as Error).message);
      void loadMenu();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title="السلة"
      footer={
        <View className="gap-2">
          {error ? (
            <Text accessibilityRole="alert" className="text-center font-semibold text-destructive">
              {error}
            </Text>
          ) : null}
          <Button disabled={busy || closed || unpayable} className={busy || closed || unpayable ? "opacity-50" : ""} onPress={() => void submit()}>
            {closed ? "الفرع لا يستقبل الطلبات الآن" : unpayable ? "الدفع غير متاح الآن" : busy ? "جارٍ إرسال الطلب" : `الدفع  ${sar(total)}`}
          </Button>
        </View>
      }
    >
      <View className="overflow-hidden rounded-card bg-card">
        {cart.map((line, i) => (
          <View key={line.key} className={`flex-row items-center gap-3 p-inset ${i ? "border-t border-border" : ""}`}>
            <View className="flex-1">
              <Text className="font-bold">{line.name}</Text>
              {line.choiceNames.length ? <Text variant="caption">{line.choiceNames.join("، ")}</Text> : null}
              <Text className="text-primary">{sar(line.unitPrice * line.quantity)}</Text>
            </View>
            <Quantity value={line.quantity} min={0} label={line.name} onChange={(next) => setQuantity(line.key, next)} />
          </View>
        ))}
      </View>

      <Button variant="tinted" onPress={() => router.dismissTo("/menu")}>
        أضف أصنافًا أخرى
      </Button>

      <View className="gap-3">
        <Text variant="subtitle">{delivery ? "التوصيل" : "الاستلام"}</Text>
        <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
          <Icon name={delivery ? "bicycle" : "bag.fill"} size={24} color={c.primary} />
          <View className="flex-1">
            <Text className="font-bold">{delivery ? "توصيل إلى عنوانك" : "استلام من الفرع"}</Text>
            <Text variant="caption">{delivery ? (address?.details ?? "أضف عنوان التوصيل") : `${branch.name}، ${branch.address}`}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={delivery ? "تغيير عنوان التوصيل" : "تغيير طريقة الاستلام"} onPress={() => router.dismissTo(delivery ? "/address" : "/service")} className="min-h-[44px] justify-center px-2 active:opacity-50">
            <Text className="font-bold text-primary">تغيير</Text>
          </Pressable>
        </View>
      </View>

      <View className="gap-4">
        <Text variant="subtitle">بياناتك</Text>
        <Field label="الاسم" value={name} onChangeText={setName} maxLength={60} autoComplete="name" textContentType="name" error={showErrors ? nameError : null} />
        <Field label="رقم الجوال" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={showErrors ? phoneError : null} />
        <Field label="ملاحظة للفرع (اختياري)" value={note} onChangeText={setNote} maxLength={300} />
      </View>

      <View className="gap-1">
        {fee > 0 ? <Row label="رسوم التوصيل" value={sar(fee)} /> : null}
        <Row label="الإجمالي" value={sar(total)} bold />
      </View>
    </Screen>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View className="flex-row justify-between">
      <Text className={bold ? "text-lg font-bold" : ""}>{label}</Text>
      <Text className={bold ? "text-lg font-bold" : ""}>{value}</Text>
    </View>
  );
}

function Field({ label, error, ...input }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View className="gap-1.5">
      <Text className="font-semibold">{label}</Text>
      <Input accessibilityLabel={label} {...input} className="bg-card" style={{ fontFamily: "Cairo_400Regular", textAlign: "right" }} />
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
