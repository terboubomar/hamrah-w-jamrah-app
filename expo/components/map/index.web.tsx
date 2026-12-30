import { embedUrl, type Place } from "@/lib/branches";

/** A Google map with a pin on `place`. Fills its parent. */
export function GoogleMap({ place, title }: { place: Place; title: string }) {
  return <iframe title={title} src={embedUrl(place)} style={{ border: 0, width: "100%", height: "100%", display: "block" }} />;
}
