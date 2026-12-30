import { Linking, TurboModuleRegistry } from "react-native";
import type { WebView as WebViewType } from "react-native-webview";

import { Button } from "@/components/ui/Button";
import { embedUrl, pinLink, type Place } from "@/lib/branches";

// A test build made before the map was added lacks the web view, and importing it there would crash the app.
const WebView = TurboModuleRegistry.get("RNCWebViewModule")
  ? (require("react-native-webview") as { WebView: typeof WebViewType }).WebView
  : null;

/** A Google map with a pin on `place`. Fills its parent. */
export function GoogleMap({ place, title }: { place: Place; title: string }) {
  if (!WebView)
    return (
      <Button variant="tinted" className="m-auto" onPress={() => void Linking.openURL(pinLink(place))}>
        افتح في خرائط Google
      </Button>
    );
  // Google only serves this map inside a frame.
  const html = `<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body,iframe{margin:0;border:0;width:100%;height:100%;display:block}</style><iframe src="${embedUrl(place)}"></iframe>`;
  return (
    <WebView
      accessibilityLabel={title}
      source={{ html, baseUrl: "https://maps.google.com" }}
      style={{ flex: 1, backgroundColor: "transparent" }}
      scrollEnabled={false}
      setSupportMultipleWindows={false}
      // The map stays in its frame; links on it open in Google Maps or the browser.
      onShouldStartLoadWithRequest={(request) => {
        if (request.isTopFrame !== true || /^(about:|https:\/\/maps\.google\.com\/?$)/.test(request.url)) return true;
        void Linking.openURL(request.url);
        return false;
      }}
    />
  );
}
