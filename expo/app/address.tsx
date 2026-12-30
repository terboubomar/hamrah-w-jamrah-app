import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";

import { Icon } from "@/components/icon";
import { GoogleMap } from "@/components/map";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { locate } from "@/lib/locate";
import { saveAddress, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function AddressScreen() {
  const router = useRouter();
  const c = useThemeColors();
  const { address, branch } = useStore();
  const [place, setPlace] = useState(address?.place ?? null);
  const [details, setDetails] = useState(address?.details ?? "");
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function find() {
    setError(null);
    setFinding(true);
    const found = await locate();
    setFinding(false);
    if (typeof found === "string") setError(found);
    else setPlace(found);
  }

  function next() {
    if (details.trim().length < 5) return setError("اكتب الحي والشارع ورقم المنزل.");
    saveAddress({ details: details.trim(), place });
    router.push("/menu");
  }

  return (
    <Screen
      title="إلى أين نوصّل طلبك؟"
      footer={
        <View className="gap-2">
          {error ? (
            <Text accessibilityRole="alert" className="text-center font-semibold text-destructive">
              {error}
            </Text>
          ) : null}
          <Button className="min-h-[52px]" onPress={next}>
            التوصيل إلى هذا العنوان
          </Button>
        </View>
      }
    >
      <View className="overflow-hidden rounded-hero bg-muted" style={{ height: 260 }}>
        <GoogleMap key={place ? `${place.lat},${place.lng}` : "branch"} place={place ?? branch} title={place ? "موقع التوصيل" : "موقع الفرع"} />
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={finding}
        onPress={() => void find()}
        className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-control bg-primary/15 active:opacity-60"
      >
        {finding ? <ActivityIndicator color={c.primary} /> : <Icon name="location.fill" size={20} color={c.primary} />}
        <Text className="font-bold text-primary">{finding ? "جارٍ تحديد موقعك" : place ? "تحديث موقعي" : "استخدم موقعي الحالي"}</Text>
      </Pressable>
      <View className="gap-1.5">
        <Text className="font-semibold">تفاصيل العنوان</Text>
        <Input
          accessibilityLabel="تفاصيل العنوان"
          placeholder="الحي، الشارع، رقم المنزل أو الشقة"
          value={details}
          onChangeText={setDetails}
          maxLength={220}
          className="bg-card"
          style={{ fontFamily: "Cairo_400Regular", textAlign: "right" }}
        />
      </View>
    </Screen>
  );
}
