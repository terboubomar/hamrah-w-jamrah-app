import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import type { Place } from "./branches";

/** Where the phone is now, or an Arabic message that is ready to show. */
export async function locate(): Promise<Place | string> {
  // A test build made before this was added has no location module.
  if (Platform.OS !== "web" && !requireOptionalNativeModule("ExpoLocation")) return "تحديد الموقع غير متاح في هذه النسخة. اكتب العنوان.";
  const Location = require("expo-location") as typeof import("expo-location");
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return "لم تسمح بتحديد موقعك. اسمح به من إعدادات الجهاز أو اكتب العنوان.";
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: coords.latitude, lng: coords.longitude };
  } catch {
    return "تعذّر تحديد موقعك. حاول مجددًا أو اكتب العنوان.";
  }
}
