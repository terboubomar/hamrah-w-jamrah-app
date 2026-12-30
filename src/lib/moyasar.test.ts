import { afterEach, expect, it, vi } from "vitest";

import { isConfigured, isTestMode } from "./moyasar.server";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["sk_test_abc123", true, true],
  [' "sk_test_abc123"\n', true, true],
  ["sk_live_abc123", true, false],
  ["pk_test_abc123", false, false],
  ["", false, false],
])("reads the key %j", (key, configured, test) => {
  vi.stubEnv("MOYASAR_SECRET_KEY", key);
  expect([isConfigured(), isTestMode()]).toEqual([configured, test]);
});
