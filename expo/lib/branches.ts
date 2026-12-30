export type Branch = { id: string; name: string; address: string; hours: string; phone: string; map: string };

// Phone and hours are the ones on the brand's own Instagram (December 2026). A new branch is one more entry here.
export const branches: [Branch, ...Branch[]] = [
  {
    id: "qatif-zahra",
    name: "القطيف، حي\u00A0الزهراء",
    address: "شارع الحارث التميمي",
    hours: "من 5:00 مساءً إلى 3:00 فجرًا",
    phone: "0567756213",
    map: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("حمرة وجمرة القطيف"),
  },
];
