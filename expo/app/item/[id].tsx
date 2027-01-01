import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { FavouriteButton } from "@/components/favourite";
import { Field } from "@/components/field";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { MenuItem, MenuOption } from "@/lib/api";
import { success } from "@/lib/haptics";
import { joinNote, mealAdds, OFFERS, removable, splitNote } from "@/lib/orders";
import { addToCart, type CartLine, sar, saveDislikes, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function ItemScreen() {
  // `line` names the cart line being edited.
  const { id, line } = useLocalSearchParams<{ id: string; line?: string }>();
  const c = useThemeColors();
  const menu = useMenu();
  const { menuError, cart } = useStore();
  const editing = cart.find((l) => l.key === line);
  const item = menu?.items.find((i) => i.id === id);
  if (item) return <ItemDetails key={item.id} item={item} editing={editing} />;
  return (
    <Screen title="الصنف">
      {menu || menuError ? <Text>{menu ? "هذا الصنف غير متوفر الآن." : menuError}</Text> : <ActivityIndicator color={c.primary} />}
    </Screen>
  );
}

function ItemDetails({ item, editing }: { item: MenuItem; editing?: CartLine }) {
  const router = useRouter();
  const [quantity, setQuantity] = useState(editing?.quantity ?? 1);
  const [picked, setPicked] = useState<string[]>(editing?.choiceIds ?? []);
  const [adds, setAdds] = useState<string[]>([]);
  const menu = useMenu();
  const { dislikes } = useStore();
  const parts = removable(menu, item, picked);
  const offer = menu?.categories.some((category) => category.id === item.category_id && OFFERS.includes(category.name));
  const usual = parts.filter((part) => dislikes.includes(part));
  const [before] = useState(() => (editing ? splitNote(editing.note ?? "", parts) : { without: dislikes, text: "" }));
  const [without, setWithout] = useState(before.without);
  // In the menu's order, so the same choices always make the same cart line. An offer's parts change with its sandwiches.
  const left = parts.filter((part) => without.includes(part));
  // Until the customer touches it, the box shows whether something here is already remembered.
  const [touched, setTouched] = useState<boolean | null>(null);
  const always = touched ?? (!editing && usual.length > 0);
  const [note, setNote] = useState(before.text);

  const inOption = (option: MenuOption) => picked.filter((p) => option.choices.some((ch) => p === `${option.id}:${ch.id}`));
  const missing = item.options.find((o) => inOption(o).length < o.min);
  const extras = item.options.reduce(
    (sum, o) => sum + o.choices.reduce((s, ch) => s + (picked.includes(`${o.id}:${ch.id}`) ? ch.price : 0), 0),
    0,
  );

  // The line being edited is already in the cart, next to whatever was added with it.
  const meal = editing ? [] : mealAdds(menu, item);
  const added = meal.filter((a) => adds.includes(a.id));

  function toggle(option: MenuOption, choiceId: string) {
    const value = `${option.id}:${choiceId}`;
    const current = inOption(option);
    if (picked.includes(value)) {
      // A required single choice changes by picking another one.
      if (option.min === 1 && option.max === 1) return;
      setPicked(picked.filter((p) => p !== value));
    } else if (option.max === 1) {
      setPicked([...picked.filter((p) => !current.includes(p)), value]);
    } else if (current.length < option.max) {
      setPicked([...picked, value]);
    }
  }

  return (
    <Screen
      title=""
      footer={
        <View className="flex-row items-center gap-3">
          <Quantity value={quantity} label={item.name} onChange={setQuantity} />
          <Button
            className={`flex-1 ${missing ? "opacity-50" : ""}`}
            disabled={Boolean(missing)}
            onPress={() => {
              success();
              if (always || (!editing && usual.length)) saveDislikes([...dislikes.filter((part) => !parts.includes(part)), ...(always ? left : [])]);
              addToCart(item, picked, quantity, joinNote(left, note), editing?.key);
              for (const add of added) addToCart(add, [], quantity);
              router.back();
            }}
          >
            {missing ? `اختر ${missing.name}` : `${editing ? "حفظ التعديل" : "أضف للسلة"}  ${sar((item.price + extras + added.reduce((sum, a) => sum + a.price, 0)) * quantity)}`}
          </Button>
        </View>
      }
    >
      {item.image_url ? <Image source={item.image_url} style={{ width: "100%", aspectRatio: 1.15, borderRadius: 28 }} transition={150} contentFit="cover" /> : null}
      <View className="gap-1">
        <View className="flex-row items-start gap-3">
          <Text className="flex-1 text-3xl font-bold leading-[44px]">{item.name}</Text>
          <FavouriteButton item={item} />
        </View>
        {item.description ? <Text className="text-muted-foreground">{item.description}</Text> : null}
        <View className="flex-row items-baseline gap-4">
          <Text className="text-lg font-bold text-primary">{sar(item.price)}</Text>
          {item.calories ? <Text className="text-muted-foreground">{`${item.calories} سعرة حرارية`}</Text> : null}
        </View>
      </View>
      {item.options.map((option) => (
        <View key={option.id} className="gap-3">
          <View className="flex-row items-baseline justify-between">
            <Text variant="subtitle">{option.name}</Text>
            <Text variant="caption" className={option.min > inOption(option).length ? "font-bold text-primary" : ""}>
              {option.min > 0 ? (inOption(option).length < option.min ? "مطلوب" : "تم الاختيار") : option.max > 1 ? `اختياري، حتى ${option.max}` : "اختياري"}
            </Text>
          </View>
          <View className="overflow-hidden rounded-card bg-card">
            {option.choices.map((choice, i) => {
              const selected = picked.includes(`${option.id}:${choice.id}`);
              return (
                <Pressable
                  key={choice.id}
                  accessibilityRole={option.max === 1 ? "radio" : "checkbox"}
                  aria-checked={selected}
                  onPress={() => toggle(option, choice.id)}
                  className={`min-h-[52px] flex-row items-center gap-3 px-inset active:bg-muted ${i ? "border-t border-border" : ""}`}
                >
                  <View
                    className={`h-6 w-6 items-center justify-center border-2 ${option.max === 1 ? "rounded-full" : "rounded-md"} ${selected ? "border-primary bg-primary" : "border-muted-foreground"}`}
                  >
                    {selected ? <View className={`h-2 w-2 bg-primary-foreground ${option.max === 1 ? "rounded-full" : "rounded-sm"}`} /> : null}
                  </View>
                  <Text className="flex-1">{choice.name}</Text>
                  {choice.price > 0 ? <Text className="text-muted-foreground">{`+ ${sar(choice.price)}`}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {parts.length ? (
        <View className="gap-3">
          <View className="flex-row items-baseline justify-between gap-4">
            <Text variant="subtitle" className="shrink-0">على ذوقك</Text>
            <Text variant="caption" className="shrink">{offer ? "المس ما لا تريده في كل الساندوتشات" : "المس ما لا تريده"}</Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {parts.map((part) => {
              const out = without.includes(part);
              return (
                <Pressable
                  key={part}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`بدون ${part}`}
                  aria-checked={out}
                  onPress={() => setWithout(out ? without.filter((w) => w !== part) : [...without, part])}
                  className={`min-h-[44px] justify-center rounded-full border px-5 active:opacity-60 ${out ? "border-primary bg-background" : "border-card bg-card"}`}
                >
                  <Text className={out ? "font-bold text-primary line-through" : ""}>{part}</Text>
                </Pressable>
              );
            })}
          </View>
          {left.length || usual.length ? (
            <Pressable accessibilityRole="checkbox" aria-checked={always} onPress={() => setTouched(!always)} className="min-h-[44px] flex-row items-center gap-3 active:opacity-60">
              <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${always ? "border-primary bg-primary" : "border-muted-foreground"}`}>
                {always ? <View className="h-2 w-2 rounded-sm bg-primary-foreground" /> : null}
              </View>
              <Text className="flex-1">تذكّر اختياري في كل الأصناف</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {meal.length ? (
        <View className="gap-3">
          <View className="flex-row items-baseline justify-between">
            <Text variant="subtitle">كمّلها وجبة</Text>
            <Text variant="caption">{quantity > 1 ? `${quantity} من كل إضافة` : "اختياري"}</Text>
          </View>
          <View className="overflow-hidden rounded-card bg-card">
            {meal.map((add, i) => {
              const on = adds.includes(add.id);
              return (
                <Pressable
                  key={add.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={`${add.name}، ${sar(add.price)}`}
                  aria-checked={on}
                  onPress={() => setAdds(on ? adds.filter((a) => a !== add.id) : [...adds, add.id])}
                  className={`min-h-[72px] flex-row items-center gap-3 px-inset py-2 active:bg-muted ${i ? "border-t border-border" : ""}`}
                >
                  {add.image_url ? <Image source={add.image_url} style={{ width: 56, height: 56, borderRadius: 14 }} contentFit="cover" transition={150} /> : null}
                  <Text className="flex-1 font-bold">{add.name}</Text>
                  <Text className="text-muted-foreground">{`+ ${sar(add.price)}`}</Text>
                  <View className={`h-6 w-6 items-center justify-center rounded-md border-2 ${on ? "border-primary bg-primary" : "border-muted-foreground"}`}>
                    {on ? <View className="h-2 w-2 rounded-sm bg-primary-foreground" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <Field
        label="ملاحظة على الصنف (اختياري)"
        placeholder="مثال: الصوص على جنب"
        hint="الملاحظة لا تغيّر السعر. إن كانت لديك حساسية، فاتصل بالفرع قبل الطلب."
        value={note}
        onChangeText={setNote}
        maxLength={70}
        multiline
      />
    </Screen>
  );
}
