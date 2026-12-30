import type { SFSymbol } from "expo-symbols";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import type { Branch } from "@/lib/branches";
import { useThemeColors } from "@/lib/theme";

/** A branch's name with its hours, phone and location beside it, each one tap on an icon. */
export function BranchHeader({ branch, children }: { branch: Branch; children?: React.ReactNode }) {
  const [hours, setHours] = useState(false);
  return (
    <View className="gap-3">
      <View className="flex-row items-start gap-3">
        <View className="flex-1">
          <Text className="text-lg font-bold">{branch.name}</Text>
          <Text variant="caption">{branch.address}</Text>
        </View>
        <View className="flex-row gap-2">
          <Action icon="clock" label="أوقات العمل" on={hours} onPress={() => setHours(!hours)} />
          <Action icon="phone.fill" label={`اتصل بالفرع ${branch.phone}`} onPress={() => void Linking.openURL(`tel:${branch.phone}`)} />
          <Action icon="mappin.and.ellipse" label="افتح الموقع في الخريطة" onPress={() => void Linking.openURL(branch.map)} />
        </View>
      </View>
      {hours ? (
        <View accessibilityLiveRegion="polite" className="flex-row justify-between rounded-control bg-muted px-4 py-3">
          <Text>أوقات العمل</Text>
          <Text className="font-bold">{branch.hours}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Action({ icon, label, on, onPress }: { icon: SFSymbol; label: string; on?: boolean; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={on}
      onPress={onPress}
      className={`h-11 w-11 items-center justify-center rounded-full active:opacity-60 ${on ? "bg-primary" : "bg-muted"}`}
    >
      <Icon name={icon} size={21} color={on ? c.primaryForeground : c.primary} />
    </Pressable>
  );
}
