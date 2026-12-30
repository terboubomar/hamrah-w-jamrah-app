import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Field } from "@/components/field";
import { Quantity } from "@/components/quantity";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { MenuItem, MenuOption } from "@/lib/api";
import { success } from "@/lib/haptics";
import { addToCart, type CartLine, sar, useMenu, useStore } from "@/lib/store";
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
  const [note, setNote] = useState(editing?.note ?? "");

  const inOption = (option: MenuOption) => picked.filter((p) => option.choices.some((ch) => p === `${option.id}:${ch.id}`));
  const missing = item.options.find((o) => inOption(o).length < o.min);
  const extras = item.options.reduce(
    (sum, o) => sum + o.choices.reduce((s, ch) => s + (picked.includes(`${o.id}:${ch.id}`) ? ch.price : 0), 0),
    0,
  );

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
              addToCart(item, picked, quantity, note.trim(), editing?.key);
              router.back();
            }}
          >
            {missing ? `اختر ${missing.name}` : `${editing ? "حفظ التعديل" : "أضف للسلة"}  ${sar((item.price + extras) * quantity)}`}
          </Button>
        </View>
      }
    >
      {item.image_url ? <Image source={item.image_url} style={{ width: "100%", aspectRatio: 1.15, borderRadius: 28 }} transition={150} contentFit="cover" /> : null}
      <View className="gap-1">
        <Text className="text-3xl font-bold leading-[44px]">{item.name}</Text>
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
      <Field
        label="ملاحظة على الصنف (اختياري)"
        placeholder="مثال: الصوص على جنب"
        hint="الملاحظة لا تغيّر السعر. إن كانت لديك حساسية، فاتصل بالفرع قبل الطلب."
        value={note}
        onChangeText={setNote}
        maxLength={140}
        multiline
      />
    </Screen>
  );
}
