import { useEffect, useImperativeHandle, useRef, useState } from "react";

import type { Place } from "@/lib/branches";
import { pinMapHtml, type PinMapMessage, type PinMapProps } from "@/lib/pin-map";

export function PinMap({ start, onPlace, onError, ref }: PinMapProps) {
  const [html] = useState(() => pinMapHtml(start));
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const waiting = useRef<Place | null>(null);

  const move = (place: Place) => {
    if (ready.current) frame.current?.contentWindow?.postMessage({ type: "move", ...place }, "*");
    else waiting.current = place;
  };
  useImperativeHandle(ref, () => ({ moveTo: move }), []);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      const message = JSON.parse(e.data) as PinMapMessage;
      if (message.type === "place") onPlace({ lat: message.lat, lng: message.lng });
      else if (message.type === "error") onError();
      else {
        ready.current = true;
        if (waiting.current) move(waiting.current);
      }
    };
    window.addEventListener("message", listen);
    return () => window.removeEventListener("message", listen);
  }, [onPlace, onError]);

  return <iframe ref={frame} title="خريطة لتحديد موقع التوصيل" srcDoc={html} style={{ border: 0, width: "100%", height: "100%", display: "block" }} />;
}
