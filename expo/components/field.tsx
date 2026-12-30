import { type TextInputProps, View } from "react-native";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";

export function Field({ label, error, hint, style, ...input }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  return (
    <View className="gap-1.5">
      <Text className="font-semibold">{label}</Text>
      <Input accessibilityLabel={label} {...input} className="bg-card" style={[{ fontFamily: "Cairo_400Regular", textAlign: "right" }, input.multiline ? { minHeight: 88, textAlignVertical: "top" } : null, style]} />
      {hint ? <Text variant="caption">{hint}</Text> : null}
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
