import type { SFSymbol } from "expo-symbols";
import { useRouter } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import { BranchStatus } from "@/components/branch-actions";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { branches, directionsTo } from "@/lib/branches";
import { chooseBranch, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

// shortcut: every branch shares one open/closed switch; add search and distance with the second branch.
export default function BranchesScreen() {
  const router = useRouter();
  const { branch: chosen } = useStore();
  return (
    <Screen title="الفروع">
      <View className="gap-3">
        {branches.map((branch) => (
          <View key={branch.id} className={`flex-row items-center rounded-card border-2 bg-card pe-2 ${branch.id === chosen.id ? "border-primary" : "border-card"}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`اختر فرع ${branch.name}، ${branch.hours}`}
              aria-selected={branch.id === chosen.id}
              onPress={() => {
                chooseBranch(branch);
                router.dismissTo("/");
              }}
              className="flex-1 py-3 ps-4 active:opacity-60"
            >
              <Text className="font-bold">{branch.name}</Text>
              <BranchStatus />
              <Text variant="caption">{branch.hours}</Text>
            </Pressable>
            <Action icon="arrow.triangle.turn.up.right.diamond.fill" label={`الاتجاهات إلى فرع ${branch.name}`} url={directionsTo(branch)} />
            <Action icon="phone.fill" label={`اتصال بفرع ${branch.name}`} url={`tel:${branch.phone}`} />
          </View>
        ))}
      </View>
    </Screen>
  );
}

function Action({ icon, label, url }: { icon: SFSymbol; label: string; url: string }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => void Linking.openURL(url)} className="h-12 w-11 items-center justify-center active:opacity-50">
      <Icon name={icon} size={24} color={c.primary} />
    </Pressable>
  );
}
