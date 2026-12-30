import { Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { useThemeColors } from "@/lib/theme";

export function Quantity({ value, min = 1, label, onChange }: { value: number; min?: number; label: string; onChange: (next: number) => void }) {
  const c = useThemeColors();
  const button = (step: 1 | -1) => {
    const next = value + step;
    const removes = next === 0;
    const off = next < min || next > 20;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={removes && !off ? `حذف ${label} من السلة` : `${step > 0 ? "زيادة" : "تقليل"} عدد ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => {
          tick();
          onChange(next);
        }}
        className="h-11 w-11 items-center justify-center active:opacity-50"
        style={{ opacity: off ? 0.35 : 1 }}
      >
        <Icon name={step > 0 ? "plus" : removes && !off ? "trash" : "minus"} size={20} color={c.primary} />
      </Pressable>
    );
  };
  return (
    <View className="flex-row items-center rounded-full bg-muted">
      {button(1)}
      <Text accessibilityLabel={`العدد ${value}`} className="min-w-[24px] text-center font-bold">
        {value}
      </Text>
      {button(-1)}
    </View>
  );
}
