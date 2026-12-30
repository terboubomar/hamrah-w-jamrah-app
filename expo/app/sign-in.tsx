import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";

import { Field } from "@/components/field";
import { Screen } from "@/components/screen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { type ApiError, sendCode, verifyCode } from "@/lib/api";
import { success } from "@/lib/haptics";
import { digitsOf, validPhone } from "@/lib/phone";
import { signIn, useStore } from "@/lib/store";

/** Signs the customer in with a code sent by SMS, then returns to where they were. */
export default function SignInScreen() {
  const router = useRouter();
  const { customer } = useStore();
  // "1" when the phone was just typed on the account form, so it is not asked for twice.
  const { send: sendNow } = useLocalSearchParams<{ send?: string }>();
  const started = useRef(false);
  const [phone, setPhone] = useState(customer.phone);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const checking = useRef(false);
  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resendAt]);

  function startWait() {
    setNow(Date.now());
    setResendAt(Date.now() + 60_000);
  }

  async function send() {
    if (busy) return;
    if (!validPhone(phone)) return setError("اكتب رقم جوال سعودي يبدأ بـ 05.");
    setBusy(true);
    setError(null);
    try {
      await sendCode(phone);
      setCode("");
      setSentTo(phone);
      startWait();
    } catch (failed) {
      setError((failed as Error).message);
      // The earlier code still works, so let the customer type it.
      if ((failed as ApiError).code === "code_just_sent") {
        setSentTo(phone);
        startWait();
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (sendNow !== "1" || started.current) return;
    started.current = true;
    void send();
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verify(value: string) {
    if (checking.current || !sentTo) return;
    checking.current = true;
    setBusy(true);
    setError(null);
    try {
      signIn(await verifyCode(sentTo, value));
      success();
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (failed) {
      setError((failed as Error).message);
      setCode("");
    } finally {
      checking.current = false;
      setBusy(false);
    }
  }

  function typePhone(value: string) {
    setPhone(value);
    setError(null);
  }

  function typeCode(value: string) {
    const digits = digitsOf(value).slice(0, 6);
    setCode(digits);
    if (digits) setError(null);
    // The sixth digit, or the phone filling the code in, is enough.
    if (digits.length === 6) void verify(digits);
  }

  if (!sentTo)
    return (
      <Screen
        title="تسجيل الدخول"
        footer={
          <Button className={`min-h-[52px] ${busy ? "opacity-50" : ""}`} disabled={busy} onPress={() => void send()}>
            {busy ? "جارٍ إرسال الرمز" : "أرسل الرمز"}
          </Button>
        }
      >
        <Text>اكتب رقم جوالك وسنرسل لك رمز تأكيد في رسالة نصية.</Text>
        <Field label="رقم الجوال" value={phone} onChangeText={typePhone} maxLength={20} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" autoFocus onSubmitEditing={() => void send()} error={error} />
      </Screen>
    );

  return (
    <Screen
      title="رمز التأكيد"
      footer={
        <Button className={`min-h-[52px] ${busy || code.length < 6 ? "opacity-50" : ""}`} disabled={busy || code.length < 6} onPress={() => void verify(code)}>
          {busy ? "جارٍ التأكد" : "تأكيد"}
        </Button>
      }
    >
      <View className="gap-1">
        <Text>أرسلنا رمزًا من 6 أرقام إلى</Text>
        <View className="flex-row items-center gap-3">
          <Text className="text-lg font-bold" style={{ writingDirection: "ltr" }}>
            {digitsOf(sentTo)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="تغيير رقم الجوال"
            onPress={() => {
              setSentTo(null);
              setError(null);
            }}
            className="min-h-[44px] justify-center px-2 active:opacity-50"
          >
            <Text className="font-bold text-primary">تغيير</Text>
          </Pressable>
        </View>
      </View>
      <Field
        key="code"
        label="الرمز"
        value={code}
        onChangeText={typeCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        maxLength={6}
        style={{ fontFamily: "Cairo_700Bold", fontSize: 28, letterSpacing: 8, textAlign: "center", writingDirection: "ltr" }}
        error={error}
      />
      <Button variant="ghost" disabled={busy || wait > 0} className={wait > 0 ? "opacity-60" : ""} onPress={() => void send()}>
        {wait > 0 ? `إعادة الإرسال بعد ${wait} ثانية` : "أعد إرسال الرمز"}
      </Button>
    </Screen>
  );
}
