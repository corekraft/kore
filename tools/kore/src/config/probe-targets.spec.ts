import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { platformPlan } from "./platform-domain.js";
import { probeTargetHelmArgs, probeTargets } from "./probe-targets.js";
import type { ServiceRecord } from "./service-registrations.js";

vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("./platform-domain.js", () => ({ platformPlan: vi.fn() }));

const shop: ServiceRecord = { name: "shop", organization: "platform" };
const blog: ServiceRecord = { name: "blog", organization: "canary" };
const environment = fakeEnvironment({ name: "local" });
const probes = "kore-service-probes";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
});

test("each registered Service has exactly one target, at its HTTPS host under its organization and the platform domain", () => {
  expect(probeTargets([shop, blog], "kore.internal")).toEqual([
    { service: "shop", host: "shop.platform.kore.internal" },
    { service: "blog", host: "blog.canary.kore.internal" },
  ]);
});

test("a Service that is no longer registered has no target, and with no Service there are none", () => {
  expect(probeTargets([blog], "kore.internal")).toEqual([
    { service: "blog", host: "blog.canary.kore.internal" },
  ]);
  expect(probeTargets([], "kore.internal")).toEqual([]);
});

test("with service-probes on, the probes component is handed its targets as JSON, under the environment's platform domain", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(probeTargetHelmArgs(environment, probes, [shop])).toEqual([
    "--set-json",
    'targets=[{"service":"shop","host":"shop.platform.kore.internal"}]',
  ]);
  expect(vi.mocked(platformPlan)).toHaveBeenCalledWith(
    environment,
    process.env,
  );
});

test("with service-probes off, the probes component is handed no targets, and the platform domain is not read", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(probeTargetHelmArgs(environment, probes, [shop])).toEqual([]);
  expect(vi.mocked(platformPlan)).not.toHaveBeenCalled();
});

test("no other component is handed probe targets, and the flag is never consulted for it", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(probeTargetHelmArgs(environment, "grafana", [shop])).toEqual([]);
  expect(vi.mocked(featureEnabled)).not.toHaveBeenCalled();
});
