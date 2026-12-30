import { useRouter } from "expo-router";
import { useState } from "react";

import { Field } from "@/components/field";
import { PhoneConfirmed } from "@/components/phone-confirmed";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { success } from "@/lib/haptics";
import { validPhone } from "@/lib/phone";
import { saveCustomer, useStore } from "@/lib/store";

export default function ProfileScreen() {
  const router = useRouter();
  const { customer, session } = useStore();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [showErrors, setShowErrors] = useState(false);
  const nameError = name.trim() ? null : "اكتب اسمك.";
  const phoneError = session || validPhone(phone) ? null : "اكتب رقم جوال سعودي يبدأ بـ 05.";

  function save() {
    setShowErrors(true);
    if (nameError || phoneError) return;
    saveCustomer({ name: name.trim(), phone: session?.phone ?? phone });
    success();
    if (router.canGoBack()) router.back();
    else router.replace("/account");
  }

  return (
    <Screen
      title="بياناتي"
      footer={
        <Button className="min-h-[52px]" onPress={save}>
          حفظ
        </Button>
      }
    >
      <Text className="text-muted-foreground">نستخدمها لتجهيز طلبك والتواصل معك بشأنه.</Text>
      <Field label="الاسم" value={name} onChangeText={setName} maxLength={60} autoComplete="name" textContentType="name" error={showErrors ? nameError : null} />
      {session ? (
        <PhoneConfirmed phone={session.phone} />
      ) : (
        <Field label="رقم الجوال" value={phone} onChangeText={setPhone} maxLength={20} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={showErrors ? phoneError : null} />
      )}
    </Screen>
  );
}
