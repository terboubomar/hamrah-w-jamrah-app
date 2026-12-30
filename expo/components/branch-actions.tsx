import type { SFSymbol } from "expo-symbols";
import { type ReactNode, useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import { type Branch, directionsTo } from "@/lib/branches";
import { useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Whether the branch takes orders now; nothing until the menu has answered. */
export function BranchStatus() {
  const { menu } = useStore();
  if (!menu) return null;
  const open = menu.settings.is_open;
  return (
    <View className="flex-row items-center gap-2">
      <View className={`h-2.5 w-2.5 rounded-full ${open ? "bg-[#2E8B57]" : "bg-muted-foreground"}`} />
      <Text variant="caption">{open ? "يستقبل الطلبات الآن" : "لا يستقبل الطلبات الآن"}</Text>
    </View>
  );
}

/** A branch as a place card: its name, then directions, a call and the hours, each one tap on an icon. */
export function BranchHeader({ branch, status, chosen, children }: { branch: Branch; status?: ReactNode; chosen?: boolean; children?: ReactNode }) {
  const c = useThemeColors();
  const [hours, setHours] = useState(false);
  return (
    <View className="gap-4">
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Text className="text-xl font-bold">{branch.name}</Text>
          <Text variant="caption">{branch.address}</Text>
          {status}
        </View>
        {chosen ? <Icon name="checkmark.circle.fill" size={24} color={c.primary} /> : null}
      </View>
      <View className="flex-row">
        <Action icon="arrow.triangle.turn.up.right.diamond.fill" label="الاتجاهات" main onPress={() => void Linking.openURL(directionsTo(branch))} />
        <Action icon="phone.fill" label="اتصال" hint={branch.phone} onPress={() => void Linking.openURL(`tel:${branch.phone}`)} />
        <Action icon="clock" label="أوقات العمل" on={hours} onPress={() => setHours(!hours)} />
      </View>
      {hours ? (
        <View accessibilityLiveRegion="polite" className="rounded-control bg-muted px-4 py-3">
          <Text className="text-center font-bold">{branch.hours}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Action(p: { icon: SFSymbol; label: string; hint?: string; main?: boolean; on?: boolean; onPress: () => void }) {
  const c = useThemeColors();
  const filled = p.main || p.on;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.hint ? `${p.label} ${p.hint}` : p.label}
      aria-expanded={p.on}
      onPress={p.onPress}
      className="flex-1 items-center gap-1 active:opacity-60"
    >
      <View className={`h-12 w-12 items-center justify-center rounded-full ${filled ? "bg-primary" : "bg-muted"}`}>
        <Icon name={p.icon} size={22} color={filled ? c.primaryForeground : c.primary} />
      </View>
      <Text className="text-sm font-semibold">{p.label}</Text>
    </Pressable>
  );
}
