import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { Field } from "@/components/field";
import { PickupArt } from "@/components/brand/service-art";
import { Icon } from "@/components/icon";
import { ItemShelf } from "@/components/item-shelf";
import { PhoneConfirmed } from "@/components/phone-confirmed";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { type ApiError, placeOrder } from "@/lib/api";
import { pinLink } from "@/lib/branches";
import { carNote, sectionPicks, SIDES } from "@/lib/orders";
import { digitsOf, validPhone } from "@/lib/phone";
import { addOrder, addressText, type CartLine, cartTotal, loadMenu, sar, saveCar, saveCustomer, setQuantity, signOut, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function CartScreen() {
  const router = useRouter();
  // Named by a repeated order whose items are partly gone.
  const { missing } = useLocalSearchParams<{ missing?: string }>();
  const menu = useMenu();
  const c = useThemeColors();
  const { cart, customer, branch, service, address, session, car } = useStore();
  const [name, setName] = useState(customer.name);
  const [typed, setPhone] = useState(customer.phone);
  // A returning customer confirms their details at a glance instead of meeting a form.
  const [known, setKnown] = useState(Boolean(customer.name) && validPhone(customer.phone));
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
          <View className="h-44 w-44 items-center justify-center rounded-full bg-[#BE1E2D]"><PickupArt size={120} /></View>
          <Text variant="subtitle">سلتك فارغة</Text>
          <Button className="min-h-[52px] self-stretch" onPress={() => router.dismissTo("/menu")}>تصفح القائمة</Button>
        </View>
      </Screen>
    );

  // Once the branch can text codes, the number has to be the confirmed one.
  const signIn = menu?.signIn ?? false;
  const phone = signIn && session ? session.phone : typed;
  const mustSignIn = signIn && !session;

  // Only what one tap can add, and not what is already here.
  const sides = sectionPicks(menu, SIDES).filter(({ item }) => item.options.every((o) => o.min === 0) && !cart.some((l) => l.itemId === item.id));

  const deliveryOn = menu?.settings.delivery_enabled ?? false;
  const delivery = deliveryOn && service === "delivery";
  const fee = delivery ? (menu?.settings.delivery_fee ?? 0) : 0;
  const total = cartTotal(cart) + fee;
  const toCar = branch.toCar && !delivery && car.on;
  const carError = toCar && !(car.model.trim() && car.plate.trim()) ? "اكتب نوع السيارة ولونها ورقم اللوحة." : null;
  const nameError = name.trim() ? null : "اكتب اسمك.";
  const phoneError = mustSignIn || validPhone(phone) ? null : "اكتب رقم جوال سعودي يبدأ بـ 05.";
  const closed = menu ? !menu.settings.is_open : false;
  const unpayable = menu ? !menu.paymentReady : false;

  async function submit() {
    setShowErrors(true);
    setError(null);
    if (nameError || phoneError) setKnown(false);
    if (nameError || phoneError || carError || busy) return;
    if (delivery && !address) return router.push({ pathname: "/address", params: { from: "cart" } });
    if (mustSignIn) {
      saveCustomer({ ...customer, name: name.trim() });
      return router.push("/sign-in");
    }
    setBusy(true);
    const order = {
      name: name.trim(),
      phone,
      session: signIn ? session?.session : undefined,
      fulfilment: delivery ? ("delivery" as const) : ("pickup" as const),
      // The driver opens the link; the cashier reads the words.
      address: delivery && address ? `${addressText(address)}\n${pinLink(address.place)}` : undefined,
      note: [toCar && carNote({ ...car, model: car.model.trim(), plate: car.plate.trim() }), note.trim()].filter(Boolean).join("\n") || undefined,
      items: cart.map((l) => ({ itemId: l.itemId, quantity: l.quantity, choiceIds: l.choiceIds, note: l.note })),
    };
    const content = JSON.stringify(order);
    if (request.current.content !== content) request.current = { id: randomUUID(), content };
    try {
      const placed = await placeOrder({ requestId: request.current.id, ...order });
      saveCustomer({ name: order.name, phone });
      addOrder(placed.token, toCar);
      router.push({ pathname: "/order/[token]", params: { token: placed.token, pay: "1" } });
    } catch (failed) {
      if ((failed as ApiError).code === "sign_in_required") signOut();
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
          {error || (showErrors && carError) ? (
            <Text accessibilityRole="alert" className="text-center font-semibold text-destructive">
              {error || carError}
            </Text>
          ) : null}
          {fee > 0 && !closed && !unpayable ? <Text variant="caption" className="text-center">{`يشمل رسوم التوصيل ${sar(fee)}`}</Text> : null}
          <Button disabled={busy || closed || unpayable} className={`min-h-[52px] ${busy || closed || unpayable ? "opacity-50" : ""}`} onPress={() => void submit()}>
            {closed ? "الفرع لا يستقبل الطلبات الآن" : unpayable ? "الدفع غير متاح الآن" : busy ? "جارٍ إرسال الطلب" : mustSignIn ? "تسجيل الدخول وإكمال الطلب" : `الدفع  ${sar(total)}`}
          </Button>
        </View>
      }
    >
      {missing ? (
        <View accessibilityRole="alert" className="rounded-card bg-muted p-inset">
          <Text className="font-semibold">{`غير متوفر الآن ولم نضفه: ${missing}`}</Text>
        </View>
      ) : null}
      <View>
        {cart.map((line) => (
          <Line key={line.key} line={line} image={menu?.items.find((i) => i.id === line.itemId)?.image_url} />
        ))}
        <Pressable accessibilityRole="button" onPress={() => router.dismissTo("/menu")} className="min-h-[52px] flex-row items-center justify-center gap-2 active:bg-muted">
          <Icon name="plus" size={20} color={c.primary} />
          <Text className="font-bold text-primary">أضف أصنافًا أخرى</Text>
        </Pressable>
      </View>

      {sides.length ? <ItemShelf title="أضف مع طلبك" picks={sides} /> : null}

      <View className="gap-3">
        <Text variant="subtitle">{delivery ? "التوصيل" : "الاستلام"}</Text>
        <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
          <Icon name={delivery ? "bicycle" : "bag.fill"} size={24} color={c.primary} />
          <View className="flex-1">
            <Text className="font-bold">{delivery ? "توصيل إلى عنوانك" : "استلام من الفرع"}</Text>
            <Text variant="caption">{delivery ? (address ? addressText(address) : "أضف عنوان التوصيل") : `${branch.name}، ${branch.address}`}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={delivery ? "تغيير عنوان التوصيل" : "تغيير طريقة الاستلام"} onPress={() => (delivery ? router.push({ pathname: "/address", params: { from: "cart" } }) : router.dismissTo("/"))} className="min-h-[44px] justify-center px-2 active:opacity-50">
            <Text className="font-bold text-primary">تغيير</Text>
          </Pressable>
        </View>
        {branch.toCar && !delivery ? (
          <>
            <View accessibilityRole="radiogroup" className="flex-row rounded-control bg-muted p-1">
              {[false, true].map((on) => (
                <Pressable
                  key={String(on)}
                  accessibilityRole="radio"
                  aria-checked={car.on === on}
                  onPress={() => saveCar({ ...car, on })}
                  className={`min-h-[44px] flex-1 items-center justify-center rounded-xl ${car.on === on ? "bg-background" : ""}`}
                >
                  <Text className={car.on === on ? "font-bold" : "text-muted-foreground"}>{on ? "إلى سيارتي" : "من داخل الفرع"}</Text>
                </Pressable>
              ))}
            </View>
            {car.on ? (
              <>
                <Field label="نوع السيارة ولونها" placeholder="مثال: كامري بيضاء" value={car.model} onChangeText={(model) => saveCar({ ...car, model })} maxLength={40} error={showErrors && !car.model.trim() ? "اكتب نوع السيارة ولونها." : null} />
                <Field label="رقم اللوحة" placeholder="مثال: أ ب ج 1234" value={car.plate} onChangeText={(plate) => saveCar({ ...car, plate })} maxLength={20} error={showErrors && !car.plate.trim() ? "اكتب رقم اللوحة." : null} />
                <Text variant="caption">عند وصولك اتصل بالفرع من صفحة الطلب، ونخرج لك بطلبك.</Text>
              </>
            ) : null}
          </>
        ) : null}
      </View>

      <View className="gap-4">
        <Text variant="subtitle">بياناتك</Text>
        {known && !mustSignIn ? (
          <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
            <Icon name="person.fill" size={24} color={c.primary} />
            <View className="flex-1">
              <Text className="font-bold">{name}</Text>
              <Text variant="caption" style={{ writingDirection: "ltr", textAlign: "right" }}>
                {digitsOf(phone)}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="تغيير بياناتك" onPress={() => setKnown(false)} className="min-h-[44px] justify-center px-2 active:opacity-50">
              <Text className="font-bold text-primary">تغيير</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Field label="الاسم" value={name} onChangeText={setName} maxLength={60} autoComplete="name" textContentType="name" error={showErrors ? nameError : null} />
            {signIn ? (
              session ? (
                <PhoneConfirmed phone={session.phone} />
              ) : null
            ) : (
              <Field label="رقم الجوال" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={showErrors ? phoneError : null} />
            )}
          </>
        )}
        <Field label="ملاحظة على الطلب كامل (اختياري)" value={note} onChangeText={setNote} maxLength={200} />
      </View>

      <View className="gap-3">
        <Text accessibilityRole="header" variant="subtitle">
          ملخص الطلب
        </Text>
        <View className="gap-2 rounded-card bg-card p-inset">
          <Row label={`الأصناف (${cart.reduce((sum, l) => sum + l.quantity, 0)})`} value={sar(cartTotal(cart))} />
          {delivery ? <Row label="رسوم التوصيل" value={fee > 0 ? sar(fee) : "مجانًا"} /> : null}
          <View className="mt-1 border-t border-border pt-3">
            <Row label="الإجمالي" value={sar(total)} bold />
          </View>
        </View>
      </View>
    </Screen>
  );
}

/** One line of the cart. Its photo and words open the item again, with its choices and note, to be changed. */
function Line({ line, image }: { line: CartLine; image?: string | null }) {
  const router = useRouter();
  return (
    <View className="gap-2 border-b border-border py-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`تعديل ${[line.name, ...line.choiceNames, ...(line.note ? [`ملاحظة ${line.note}`] : [])].join("، ")}`}
        onPress={() => router.push({ pathname: "/item/[id]", params: { id: line.itemId, line: line.key } })}
        className="flex-row gap-3 active:opacity-60"
      >
        {image ? <Image source={image} style={{ width: 76, height: 76, borderRadius: 14 }} contentFit="cover" transition={150} /> : null}
        <View className="flex-1">
          <Text className="font-bold">{line.name}</Text>
          {line.choiceNames.length ? <Text variant="caption">{line.choiceNames.join("، ")}</Text> : null}
          {line.note ? <Text variant="caption">{`ملاحظة: ${line.note}`}</Text> : null}
          <Text className="mt-1 text-sm font-bold text-primary">{line.note ? "تعديل" : "تعديل أو إضافة ملاحظة"}</Text>
        </View>
      </Pressable>
      <View className="flex-row items-center justify-between">
        <Text className="text-lg font-bold">{sar(line.unitPrice * line.quantity)}</Text>
        <Quantity value={line.quantity} min={0} label={line.name} onChange={(next) => setQuantity(line.key, next)} />
      </View>
    </View>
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
