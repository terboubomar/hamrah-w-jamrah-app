import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import { useThemeColors } from "@/lib/theme";

/** The number the customer proved by SMS, and the way to change it. */
export function PhoneConfirmed({ phone }: { phone: string }) {
  const router = useRouter();
  const c = useThemeColors();
  return (
    <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
      <Icon name="checkmark.circle" size={24} color={c.primary} />
      <View className="flex-1">
        <Text className="font-bold">رقم الجوال مؤكد</Text>
        <Text variant="caption" style={{ writingDirection: "ltr", textAlign: "right" }}>
          {phone}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="تغيير رقم الجوال" onPress={() => router.push("/sign-in")} className="min-h-[44px] justify-center px-2 active:opacity-50">
        <Text className="font-bold text-primary">تغيير</Text>
      </Pressable>
    </View>
  );
}
