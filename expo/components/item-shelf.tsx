import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import type { MenuItem } from "@/lib/api";
import { impact } from "@/lib/haptics";
import { addToCart, sar, useStore, usualNote } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

type Pick = { key: string; item: MenuItem; choiceIds: string[]; choiceNames: string[] };

/** A sideways row of items. A tap adds the item as shown; a `wide` card, or one with a choice still to make, opens instead. */
export function ItemShelf({ title, picks, wide }: { title: string; picks: Pick[]; wide?: boolean }) {
  return (
    <View className="gap-3">
      <Text accessibilityRole="header" variant="title">
        {title}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}>
        {picks.map(({ key, ...pick }) => (
          <Card key={key} id={key} {...pick} wide={wide} />
        ))}
      </ScrollView>
    </View>
  );
}

function Card({ id, item, choiceIds, choiceNames, wide }: Omit<Pick, "key"> & { id: string; wide?: boolean }) {
  const router = useRouter();
  const c = useThemeColors();
  const { cart } = useStore();
  const note = usualNote(item, choiceIds);
  const inCart = cart.find((l) => l.key === (note ? `${id}|${note}` : id))?.quantity ?? 0;
  const price = item.price + item.options.reduce((sum, o) => sum + o.choices.reduce((s, ch) => s + (choiceIds.includes(`${o.id}:${ch.id}`) ? ch.price : 0), 0), 0);
  const opens = wide || item.options.some((o) => o.choices.filter((ch) => choiceIds.includes(`${o.id}:${ch.id}`)).length < o.min);
  const details = wide ? item.description : choiceNames.join("، ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${wide ? "" : opens ? "اختر " : "أضف "}${item.name}${details ? `، ${details}` : ""}، ${sar(price)}${inCart && !wide ? `، في السلة ${inCart}` : ""}`}
      onPress={() => {
        if (opens) return router.push({ pathname: "/item/[id]", params: { id: item.id } });
        impact();
        addToCart(item, choiceIds, 1, note);
      }}
      className={`active:opacity-80 ${wide ? "w-72" : "w-40"}`}
    >
      <View>
        {item.image_url ? <Image source={item.image_url} style={{ width: "100%", height: wide ? 172 : 120, borderRadius: 18, borderWidth: 1, borderColor: c.border }} contentFit="cover" transition={150} /> : <View className="h-14" />}
        {wide ? null : (
          <View className={`absolute bottom-2 end-2 h-10 w-10 items-center justify-center rounded-full ${inCart ? "bg-primary" : "border border-border bg-background"}`}>
            {inCart ? <Text className="font-bold text-primary-foreground">{inCart}</Text> : <Icon name="plus" size={22} color={c.primary} />}
          </View>
        )}
      </View>
      <View className={`flex-1 gap-0.5 pt-2`}>
        <Text className={`font-bold ${wide ? "text-lg" : ""}`} numberOfLines={2}>
          {item.name}
        </Text>
        {details ? (
          <Text variant="caption" numberOfLines={wide ? 2 : 1}>
            {details}
          </Text>
        ) : null}
        <Text className="font-bold text-primary">{sar(price)}</Text>
      </View>
    </Pressable>
  );
}
