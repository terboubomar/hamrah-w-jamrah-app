import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DeliveryArt, PickupArt } from "@/components/brand/service-art";
import { Icon } from "@/components/icon";
import { BackButton } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { impact } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { addressText, chooseService, loadMenu, sar, type Service, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function ServiceScreen() {
  const router = useRouter();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const menu = useMenu();
  const { address, branch, menuError } = useStore();
  const delivery = menu?.settings.delivery_enabled ?? false;
  const fee = menu?.settings.delivery_fee ?? 0;
  const art = Math.min(width * 0.42, height * 0.24, 220);

  function pick(service: Service) {
    impact();
    chooseService(service);
    // The saved address is used as it is; it can be changed below, or in the cart.
    router.push(service === "delivery" && !address ? "/address" : "/menu");
  }

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="px-2">
        <BackButton />
      </View>
      <ScrollView contentContainerStyle={{ ...readable, flexGrow: 1, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 20), gap: 14 }}>
        <Text accessibilityRole="header" className="mb-1 text-3xl font-bold leading-[44px]">
          كيف تستلم طلبك؟
        </Text>
        <Panel title="استلام" detail={`من ${branch.name}`} ground="bg-[#BE1E2D]" art={<PickupArt size={art} />} onPress={() => pick("pickup")} />
        <Panel
          title="توصيل"
          detail={!menu ? (menuError ? "تعذّر الاتصال. اضغط للمحاولة مجددًا." : "جارٍ التحميل") : !delivery ? "غير متاح حاليًا" : fee > 0 ? `رسوم التوصيل ${sar(fee)}` : "إلى عنوانك"}
          ground="bg-[#3A3A3A]"
          art={<DeliveryArt size={art} />}
          disabled={menu ? !delivery : !menuError}
          onPress={() => (menu ? pick("delivery") : void loadMenu())}
        />
        {delivery && address ? (
          <View className="flex-row items-center gap-3 rounded-card bg-card p-inset">
            <Icon name="mappin.and.ellipse" size={24} color={c.primary} />
            <View className="flex-1">
              <Text className="font-bold">التوصيل إلى</Text>
              <Text variant="caption" numberOfLines={2}>
                {addressText(address)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تغيير عنوان التوصيل"
              onPress={() => {
                chooseService("delivery");
                router.push("/address");
              }}
              className="min-h-[44px] justify-center px-2 active:opacity-50"
            >
              <Text className="font-bold text-primary">تغيير</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Panel(p: { title: string; detail: string; ground: string; art: ReactNode; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.title}، ${p.detail}`}
      disabled={p.disabled}
      onPress={p.onPress}
      className={`min-h-[180px] flex-1 flex-row items-center overflow-hidden rounded-hero p-6 active:opacity-90 ${p.ground}`}
      style={{ maxHeight: 340 }}
    >
      <View className="flex-1 gap-1">
        <Text className="text-3xl font-bold leading-[44px] text-white">{p.title}</Text>
        <Text className="text-white">{p.detail}</Text>
      </View>
      <View style={{ opacity: p.disabled ? 0.45 : 1 }}>{p.art}</View>
    </Pressable>
  );
}
