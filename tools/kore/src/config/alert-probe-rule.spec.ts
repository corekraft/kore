import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { probeAlertHelmArgs } from "./alert-probe-rule.js";
import type { ServiceRecord } from "./service-registrations.js";

vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));

const shop: ServiceRecord = { name: "shop", organization: "platform" };
const blog: ServiceRecord = { name: "blog", organization: "canary" };
const environment = fakeEnvironment({ name: "local" });
const observability = "kore-service-observability";

beforeEach(() => {
  vi.clearAllMocks();
});

test("with service-probes on, the Service alert rules are handed each registered Service's name as JSON", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(probeAlertHelmArgs(environment, observability, [shop, blog])).toEqual([
    "--set-json",
    'probeRuleServices=["shop","blog"]',
  ]);
});

test("with service-probes off, the Service alert rules are handed no probe Services", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(probeAlertHelmArgs(environment, observability, [shop])).toEqual([]);
});

test("with no registered Service and service-probes on, the Service alert rules are handed an empty list", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(probeAlertHelmArgs(environment, observability, [])).toEqual([
    "--set-json",
    "probeRuleServices=[]",
  ]);
});

test("no other component is handed probe Services, and the flag is never consulted for it", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(probeAlertHelmArgs(environment, "grafana", [shop])).toEqual([]);
  expect(vi.mocked(featureEnabled)).not.toHaveBeenCalled();
});
