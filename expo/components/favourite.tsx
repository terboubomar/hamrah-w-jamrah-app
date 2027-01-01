import { Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import type { MenuItem } from "@/lib/api";
import { impact } from "@/lib/haptics";
import { toggleFavourite, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export function FavouriteButton({ item }: { item: MenuItem }) {
  const c = useThemeColors();
  const on = useStore().favourites.includes(item.id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${on ? "إزالة" : "حفظ"} ${item.name} ${on ? "من" : "في"} المفضلة`}
      aria-pressed={on}
      onPress={() => {
        impact();
        toggleFavourite(item.id);
      }}
      className="h-11 w-11 items-center justify-center active:opacity-70"
    >
      <View className="h-9 w-9 items-center justify-center rounded-full bg-background">
        <Icon name={on ? "heart.fill" : "heart"} size={22} color={c.primary} />
      </View>
    </Pressable>
  );
}
