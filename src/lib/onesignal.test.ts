import { afterEach, expect, it, vi } from "vitest";

import { isPushReady, isSmsReady } from "./onesignal.server";

afterEach(() => vi.unstubAllEnvs());

it("asks for SMS sign-in only once a sender name is set", () => {
  vi.stubEnv("ONESIGNAL_APP_ID", "app");
  vi.stubEnv("ONESIGNAL_API_KEY", "key");
  vi.stubEnv("ONESIGNAL_SMS_FROM", "");
  expect([isPushReady(), isSmsReady()]).toEqual([true, false]);
  vi.stubEnv("ONESIGNAL_SMS_FROM", "Hamrah");
  expect(isSmsReady()).toBe(true);
});
