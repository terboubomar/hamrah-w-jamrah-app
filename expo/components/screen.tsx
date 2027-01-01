import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { useThemeColors } from "@/lib/theme";

/** A page with a back button, a scrolling body and an optional bar fixed to the bottom. */
export function Screen({ title, children, footer, onBack }: { title: string; children: ReactNode; footer?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ paddingTop: insets.top }}
    >
      <View className="flex-row items-center px-2" style={{ minHeight: 56 }}>
        <BackButton onPress={onBack} />
        {title ? (
          <Text accessibilityRole="header" variant="subtitle" numberOfLines={1} className="flex-1 text-center text-base font-bold">
            {title}
          </Text>
        ) : null}
        {title ? <View className="w-12" /> : null}
      </View>
      <ScrollView
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ ...readable, padding: 20, paddingBottom: 32, gap: 24 }}
      >
        {children}
      </ScrollView>
      {footer ? <BottomBar>{footer}</BottomBar> : null}
    </KeyboardAvoidingView>
  );
}

export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="border-t border-border bg-background px-margin pt-3" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
      <View style={readable}>{children}</View>
    </View>
  );
}

export function BackButton({ onPress }: { onPress?: () => void }) {
  const router = useRouter();
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="رجوع"
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}
      className="h-12 w-12 items-center justify-center active:opacity-50"
    >
      {/* Arabic reads right to left, so back points right. */}
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path d="M9 5l7 7-7 7" stroke={c.foreground} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}
