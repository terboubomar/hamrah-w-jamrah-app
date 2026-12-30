import { Redirect, useLocalSearchParams } from "expo-router";
import { Linking, View } from "react-native";

import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { legal } from "@/lib/legal";
import { useStore } from "@/lib/store";

export default function LegalScreen() {
  const { page } = useLocalSearchParams<{ page: string }>();
  const { branch } = useStore();
  if (page !== "terms" && page !== "privacy") return <Redirect href="/account" />;
  const { title, updated, sections } = legal[page];
  return (
    <Screen title={title}>
      <Text variant="caption">{`آخر تحديث: ${updated}`}</Text>
      {sections.map((section) => (
        <View key={section.title} className="gap-2">
          <Text accessibilityRole="header" variant="subtitle" className="font-bold">
            {section.title}
          </Text>
          {section.text.map((line) => (
            <Text key={line} className="leading-7">
              {line}
            </Text>
          ))}
        </View>
      ))}
      <View className="gap-3">
        <Text accessibilityRole="header" variant="subtitle" className="font-bold">
          تواصل معنا
        </Text>
        <Text className="leading-7">{`لأي سؤال أو طلب، اتصل بنا على \u2066${branch.phone}\u2069.`}</Text>
        <Button variant="tinted" className="min-h-[48px]" onPress={() => void Linking.openURL(`tel:${branch.phone}`)}>
          اتصال
        </Button>
      </View>
    </Screen>
  );
}
