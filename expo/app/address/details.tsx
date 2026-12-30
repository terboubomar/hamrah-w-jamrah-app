import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { Field } from "@/components/field";
import { Icon } from "@/components/icon";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { distanceKm } from "@/lib/branches";
import { saveAddress, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

/** Step two of delivery: what the map cannot tell the driver. */
export default function AddressDetailsScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const c = useThemeColors();
  const { address, branch, place } = useStore();
  const [street, setStreet] = useState(address?.street ?? "");
  const [building, setBuilding] = useState(address?.building ?? "");
  const [unit, setUnit] = useState(address?.unit ?? "");
  const [landmark, setLandmark] = useState(address?.landmark ?? "");
  const [showErrors, setShowErrors] = useState(false);
  if (!place) return <Redirect href="/address" />;

  const streetError = street.trim().length < 3 ? "اكتب الحي والشارع." : null;
  const buildingError = building.trim() ? null : "اكتب رقم المنزل أو المبنى.";

  function save() {
    setShowErrors(true);
    if (!place || streetError || buildingError) return;
    saveAddress({ place, street: street.trim(), building: building.trim(), unit: unit.trim(), landmark: landmark.trim() });
    if (from === "account") router.dismissTo("/account");
    else if (from === "cart") router.dismissTo("/cart");
    else if (from === "menu") router.dismissTo("/menu");
    else router.push("/menu");
  }

  return (
    <Screen
      title="تفاصيل العنوان"
      footer={
        <Button className="min-h-[52px]" onPress={save}>
          {from ? "حفظ العنوان" : "حفظ العنوان وعرض القائمة"}
        </Button>
      }
    >
      <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
        <Icon name="mappin.and.ellipse" size={24} color={c.primary} />
        <View className="flex-1">
          <Text className="font-bold">تم تحديد الموقع على الخريطة</Text>
          <Text variant="caption">{`يبعد ${distanceKm(place, branch)} عن الفرع`}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="تعديل الموقع على الخريطة" onPress={() => router.back()} className="min-h-[44px] justify-center px-2 active:opacity-50">
          <Text className="font-bold text-primary">تعديل</Text>
        </Pressable>
      </View>
      <View className="gap-4">
        <Field label="الحي والشارع" value={street} onChangeText={setStreet} maxLength={90} autoComplete="street-address" textContentType="fullStreetAddress" error={showErrors ? streetError : null} />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Field label="رقم المنزل أو المبنى" value={building} onChangeText={setBuilding} maxLength={30} error={showErrors ? buildingError : null} />
          </View>
          <View className="flex-1">
            <Field label="الدور والشقة (اختياري)" value={unit} onChangeText={setUnit} maxLength={30} />
          </View>
        </View>
        <Field label="علامة قريبة تساعد المندوب (اختياري)" value={landmark} onChangeText={setLandmark} maxLength={60} />
      </View>
    </Screen>
  );
}
