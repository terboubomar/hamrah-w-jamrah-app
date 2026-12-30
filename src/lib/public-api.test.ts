import { describe, expect, it } from "vitest";

import { limit, readJson, respond } from "./public-api.server";

const from = (address: string | null, body = "{}") =>
  new Request("https://x.test", {
    method: "POST",
    body,
    headers: address ? { "cf-connecting-ip": address } : {},
  });

describe("limit", () => {
  it("stops one address without touching another, or another kind of request", async () => {
    const order = (address: string | null) =>
      respond(async () => limit(from(address), "order", 2)).then((r) => r.status);
    const statuses = [await order("1.1.1.1"), await order("1.1.1.1"), await order("1.1.1.1")];
    expect(statuses.at(-1)).toBe(429);
    expect(() => limit(from("2.2.2.2"), "order", 2)).not.toThrow();
    expect(() => limit(from("1.1.1.1"), "code", 2)).not.toThrow();
    for (let i = 0; i < 5; i++) expect(() => limit(from(null), "order", 2)).not.toThrow();
  });
});

describe("readJson", () => {
  it("reads a normal body and refuses a huge or broken one", async () => {
    expect(await readJson(from(null, '{"a":1}'))).toEqual({ a: 1 });
    const status = (body: string) =>
      respond(() => readJson(from(null, body))).then((r) => r.status);
    expect(await status(`"${"a".repeat(60_000)}"`)).toBe(413);
    expect(await status("{")).toBe(400);
  });
});
