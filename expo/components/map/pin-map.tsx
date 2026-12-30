import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Linking, TurboModuleRegistry } from "react-native";
import type { WebView as WebViewType } from "react-native-webview";

import { BASE } from "@/lib/api";
import type { Place } from "@/lib/branches";
import { pinMapHtml, type PinMapMessage, type PinMapProps } from "@/lib/pin-map";

// A test build made before the map was added lacks the web view, and importing it there would crash the app.
const WebView = TurboModuleRegistry.get("RNCWebViewModule")
  ? (require("react-native-webview") as { WebView: typeof WebViewType }).WebView
  : null;

export function PinMap({ start, onPlace, onError, ref }: PinMapProps) {
  const [html] = useState(() => pinMapHtml(start));
  const view = useRef<WebViewType<object>>(null);
  const ready = useRef(false);
  const waiting = useRef<Place | null>(null);

  const move = (place: Place) => {
    if (!WebView) onPlace(place);
    else if (ready.current) view.current?.injectJavaScript(`moveTo_(${place.lng},${place.lat});true`);
    else waiting.current = place;
  };
  useImperativeHandle(ref, () => ({ moveTo: move }));

  useEffect(() => {
    if (!WebView) onError();
  }, [onError]);
  if (!WebView) return null;

  return (
    <WebView
      ref={view}
      accessibilityLabel="خريطة لتحديد موقع التوصيل"
      // The map services ask apps to say who they are.
      source={{ html, baseUrl: BASE }}
      applicationNameForUserAgent="RestaurantOrderingApp/1.0"
      style={{ flex: 1, backgroundColor: "#E9E5DC" }}
      scrollEnabled={false}
      bounces={false}
      setSupportMultipleWindows={false}
      onError={onError}
      onMessage={(e) => {
        const message = JSON.parse(e.nativeEvent.data) as PinMapMessage;
        if (message.type === "place") onPlace({ lat: message.lat, lng: message.lng });
        else if (message.type === "error") onError();
        else {
          ready.current = true;
          if (waiting.current) move(waiting.current);
        }
      }}
      // Credits on the map open in the browser, not over it.
      onShouldStartLoadWithRequest={(request) => {
        if (request.isTopFrame !== true || request.url.startsWith("about:") || request.url.replace(/\/$/, "") === BASE) return true;
        void Linking.openURL(request.url);
        return false;
      }}
    />
  );
}
