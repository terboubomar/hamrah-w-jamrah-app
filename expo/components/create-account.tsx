import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { success } from "@/lib/haptics";
import { validPhone } from "@/lib/phone";
import { saveCustomer, useMenu, useStore } from "@/lib/store";

/** Name and phone make the account. Once the website can text codes, the phone is confirmed before it opens. */
export function CreateAccount() {
  const router = useRouter();
  const { customer } = useStore();
  const confirm = useMenu()?.signIn ?? false;
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [showErrors, setShowErrors] = useState(false);
  const nameError = name.trim() ? null : "اكتب اسمك.";
  const phoneError = validPhone(phone) ? null : "اكتب رقم جوال سعودي يبدأ بـ 05.";

  function create() {
    setShowErrors(true);
    if (nameError || phoneError) return;
    saveCustomer({ name: name.trim(), phone });
    if (confirm) router.push({ pathname: "/sign-in", params: { send: "1" } });
    else success();
  }

  return (
    <View className="gap-6">
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-3xl font-bold leading-[44px]">
          أنشئ حسابك
        </Text>
        <Text className="text-muted-foreground">طلباتك السابقة وعنوانك وبياناتك في مكان واحد.</Text>
      </View>
      <View className="gap-4">
        <Field label="الاسم" value={name} onChangeText={setName} maxLength={60} autoComplete="name" textContentType="name" error={showErrors ? nameError : null} />
        <Field label="رقم الجوال" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" onSubmitEditing={create} error={showErrors ? phoneError : null} />
      </View>
      <Button className="min-h-[52px]" onPress={create}>
        {confirm ? "المتابعة برمز التأكيد" : "إنشاء الحساب"}
      </Button>
      <Text variant="caption">بإنشاء الحساب فإنك توافق على شروط الاستخدام وسياسة الخصوصية أدناه.</Text>
    </View>
  );
}
