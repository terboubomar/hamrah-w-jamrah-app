import { useRouter } from "expo-router";
import type { SFSymbol } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CreateAccount } from "@/components/create-account";
import { Icon } from "@/components/icon";
import { ActiveOrder, Onward, PastOrder } from "@/components/order-cards";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { readable } from "@/lib/layout";
import { isPast } from "@/lib/orders";
import { digitsOf, validPhone } from "@/lib/phone";
import { setOffers } from "@/lib/push";
import { addressText, forgetCustomer, useMenu, useStore } from "@/lib/store";
import { useThemeColors } from "@/lib/theme";
import { useOrders } from "@/lib/use-orders";

export default function AccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const menu = useMenu();
  const { customer, session, address, offers } = useStore();
  const { orders, active, loaded } = useOrders();
  const c = useThemeColors();
  const [refused, setRefused] = useState(false);
  const [asking, setAsking] = useState(false);
  const phone = digitsOf(session?.phone ?? customer.phone);
  const past = orders.filter(isPast);
  const firstName = customer.name.split(/\s+/)[0];
  // Once the branch can text codes, only a confirmed number opens the account.
  const member = session !== null || (!menu?.signIn && Boolean(customer.name) && validPhone(customer.phone));
  if (!loaded) return <View className="flex-1 bg-background" />;

  return (
    <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ ...readable, padding: 20, paddingTop: insets.top + 20, gap: 28 }}>
        {member ? (
          <>
            <Text accessibilityRole="header" className="text-3xl font-bold">
              {firstName ? `أهلًا، ${firstName}` : "حسابي"}
            </Text>

            {/* No balance until the brand sets how points are earned. */}
            <View accessible className="flex-row items-center gap-4 rounded-card bg-[#BE1E2D] p-5">
              <Icon name="star.fill" size={30} color="#FFFFFF" />
              <View className="flex-1">
                <Text className="text-lg font-bold text-white">نقاطي</Text>
                <Text className="text-white">قريبًا</Text>
              </View>
            </View>

            <View className="overflow-hidden rounded-card bg-card">
              <Row
                icon="person.fill"
                label="بياناتي"
                detail={[customer.name, phone && `\u2066${phone}\u2069`].filter(Boolean).join("، ")}
                onPress={() => router.push("/profile")}
              />
              <Row icon="mappin.and.ellipse" label="عنوان التوصيل" detail={address ? addressText(address) : "أضف عنوانك"} line onPress={() => router.push({ pathname: "/address", params: { from: "account" } })} />
              <View className="min-h-[72px] flex-row items-center gap-4 border-t border-border px-inset py-3">
                <Icon name="bell.fill" size={24} color={c.primary} />
                <View className="flex-1">
                  <Text className="font-bold">عروض وأخبار</Text>
                  <Text variant="caption">{refused ? "الإشعارات متوقفة. فعّلها من إعدادات الجهاز." : "إشعارات بعروض حمرة وجمرة"}</Text>
                </View>
                {/* The browser draws the knob outside its track in right-to-left, and in teal. */}
                <View {...(Platform.OS === "web" ? { dir: "ltr" } : null)}>
                  <Switch
                    accessibilityLabel="إشعارات العروض والأخبار"
                    value={offers}
                    onValueChange={(on) => void setOffers(on).then((done) => setRefused(!done))}
                    trackColor={{ true: c.primary, false: c.mutedForeground }}
                    {...(Platform.OS === "web" ? { activeThumbColor: "#FFFFFF" } : null)}
                  />
                </View>
              </View>
            </View>

            <View className="gap-3">
              <View className="min-h-[44px] flex-row items-center justify-between">
                <Text accessibilityRole="header" variant="subtitle">
                  طلباتي
                </Text>
                {past.length > 2 ? (
                  <Pressable accessibilityRole="button" onPress={() => router.navigate("/orders")} className="min-h-[44px] justify-center px-2 active:opacity-50">
                    <Text className="font-bold text-primary">عرض الكل</Text>
                  </Pressable>
                ) : null}
              </View>
              {active.map((order) => (
                <ActiveOrder key={order.token} order={order} />
              ))}
              {past.slice(0, 2).map((order) => (
                <PastOrder key={order.token} order={order} />
              ))}
              {active.length || past.length ? null : (
                <View className="rounded-card bg-card p-inset">
                  <Text className="text-muted-foreground">يظهر أول طلب لك هنا.</Text>
                </View>
              )}
            </View>
          </>
        ) : (
          <CreateAccount />
        )}

        <View className="overflow-hidden rounded-card bg-card">
          <Row icon="doc.text" label="شروط الاستخدام" onPress={() => router.push("/legal/terms")} />
          <Row icon="lock.fill" label="سياسة الخصوصية" line onPress={() => router.push("/legal/privacy")} />
        </View>

        {member ? (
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
                      void setOffers(false);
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
    </KeyboardAvoidingView>
  );
}

function Row({ icon, label, detail, line, onPress }: { icon: SFSymbol; label: string; detail?: string; line?: boolean; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${label}، ${detail}` : label} onPress={onPress} className={`${detail ? "min-h-[72px]" : "min-h-[56px]"} flex-row items-center gap-4 px-inset py-3 active:bg-muted ${line ? "border-t border-border" : ""}`}>
      <Icon name={icon} size={24} color={c.primary} />
      <View className="flex-1">
        <Text className="font-bold">{label}</Text>
        {detail ? (
          <Text variant="caption" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Onward color={c.mutedForeground} />
    </Pressable>
  );
}
