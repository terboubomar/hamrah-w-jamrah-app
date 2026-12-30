export type Place = { lat: number; lng: number };
export type Branch = Place & { id: string; name: string; address: string; hours: string; phone: string };

// Position, phone and hours are the ones the brand keeps on its Google Maps listing (December 2026).
// A new branch is one more entry here.
export const branches: [Branch, ...Branch[]] = [
  {
    id: "qatif-zahra",
    name: "القطيف، حي\u00A0الزهراء",
    address: "شارع الحارث التميمي",
    hours: "يوميًا من 6:00\u00A0مساءً إلى 3:00\u00A0فجرًا",
    phone: "0567756213",
    lat: 26.5840098,
    lng: 50.0150492,
  },
];

/** Straight-line distance, written for a person. */
export function distanceKm(a: Place, b: Place) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const km = Math.hypot(x, (b.lat - a.lat) * rad) * 6371;
  return km < 1 ? `${Math.round((km * 1000) / 50) * 50}\u00A0م` : `${km.toFixed(1)}\u00A0كم`;
}

export const directionsTo = ({ lat, lng }: Place) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
export const pinLink = ({ lat, lng }: Place) => `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
export const embedUrl = ({ lat, lng }: Place) => `https://maps.google.com/maps?q=${lat},${lng}&z=16&hl=ar&iwloc=B&output=embed`;
