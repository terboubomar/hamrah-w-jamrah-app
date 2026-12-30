import { type TextInputProps, View } from "react-native";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";

export function Field({ label, error, style, ...input }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View className="gap-1.5">
      <Text className="font-semibold">{label}</Text>
      <Input accessibilityLabel={label} {...input} className="bg-card" style={[{ fontFamily: "Cairo_400Regular", textAlign: "right" }, style]} />
      {error ? (
        <Text accessibilityRole="alert" className="text-sm text-destructive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
