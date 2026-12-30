import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "الكاشير" },
      { name: "description", content: "الكاشير" },
      { property: "og:title", content: "الكاشير" },
      { property: "og:description", content: "الكاشير" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <h1>الكاشير</h1>
    </main>
  );
}
