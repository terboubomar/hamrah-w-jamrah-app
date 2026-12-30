import { useRouter } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BranchHeader } from "@/components/branch-actions";
import { Icon } from "@/components/icon";
import { Onward } from "@/components/order-cards";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { isActive, isPast } from "@/lib/orders";
import { digitsOf } from "@/lib/phone";
import { addressText, forgetCustomer, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";

export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const menu = useMenu();
  const { customer, session, address, orders, branch } = useStore();
  const [asking, setAsking] = useState(false);
  const phone = digitsOf(session?.phone ?? customer.phone);
  const count = orders.filter((o) => isActive(o) || isPast(o)).length;
  const known = Boolean(customer.name || phone || address || orders.length);
  const firstName = customer.name.split(/\s+/)[0];

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ ...readable, padding: 20, paddingTop: insets.top + 20, gap: 28 }}>
      <Text accessibilityRole="header" className="text-3xl font-bold leading-[44px]">
        {firstName ? `أهلًا، ${firstName}` : "حسابي"}
      </Text>

      <View className="overflow-hidden rounded-card bg-card">
        <Row
          icon="person.fill"
          label="بياناتي"
          detail={[customer.name, phone && `\u2066${phone}\u2069`].filter(Boolean).join("، ") || "أضف اسمك ورقم جوالك"}
          onPress={() => router.push("/profile")}
        />
        <Row icon="mappin.and.ellipse" label="عنوان التوصيل" detail={address ? addressText(address) : "أضف عنوانك"} line onPress={() => router.push({ pathname: "/address", params: { from: "account" } })} />
        <Row icon="bag.fill" label="طلباتي" detail={count ? "تابع طلباتك أو أعد طلبها" : "لا طلبات بعد"} line onPress={() => router.navigate("/orders")} />
      </View>

      {menu?.signIn && !session ? (
        <View className="gap-3 rounded-card bg-card p-inset">
          <Text>سجّل الدخول برقم جوالك لتجد طلباتك على أي جهاز.</Text>
          <Button className="min-h-[52px]" onPress={() => router.push("/sign-in")}>
            تسجيل الدخول
          </Button>
        </View>
      ) : null}

      <View className="gap-3">
        <Text accessibilityRole="header" variant="subtitle">
          الفرع والمساعدة
        </Text>
        <View className="rounded-card bg-card p-5">
          <BranchHeader branch={branch} />
        </View>
      </View>

      {known ? (
        <View className="gap-2">
          {session ? null : <Text variant="caption">بياناتك وطلباتك محفوظة على هذا الجهاز.</Text>}
          {asking ? (
            <View accessibilityRole="alert" className="gap-3 rounded-card bg-card p-inset">
              <Text>
                {session
                  ? "سنمسح اسمك وعنوانك وسلتك وطلباتك من هذا الجهاز. تعود طلباتك عند تسجيل الدخول برقمك."
                  : "سنمسح اسمك وجوالك وعنوانك وسلتك وسجل طلباتك من هذا الجهاز. لا يمكن التراجع."}
              </Text>
              <View className="flex-row gap-3">
                <Button variant="tinted" className="flex-1" onPress={() => setAsking(false)}>
                  إلغاء
                </Button>
                <Button
                  className="flex-1"
                  onPress={() => {
                    forgetCustomer();
                    setAsking(false);
                  }}
                >
                  {session ? "تسجيل الخروج" : "مسح البيانات"}
                </Button>
              </View>
            </View>
          ) : (
            <Button variant="ghost" className="-mx-4 self-start" onPress={() => setAsking(true)}>
              {session ? "تسجيل الخروج" : "مسح بياناتي من هذا الجهاز"}
            </Button>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Row({ icon, label, detail, line, onPress }: { icon: SFSymbol; label: string; detail: string; line?: boolean; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}، ${detail}`} onPress={onPress} className={`min-h-[72px] flex-row items-center gap-4 px-inset py-3 active:bg-muted ${line ? "border-t border-border" : ""}`}>
      <Icon name={icon} size={24} color={c.primary} />
      <View className="flex-1">
        <Text className="font-bold">{label}</Text>
        <Text variant="caption" numberOfLines={2}>
          {detail}
        </Text>
      </View>
      <Onward color={c.mutedForeground} />
    </Pressable>
  );
}
