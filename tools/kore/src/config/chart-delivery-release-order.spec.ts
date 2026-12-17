import { beforeEach, expect, test, vi } from "vitest";
import { chartDeliveryValues } from "./chart-delivery.js";
import { enabledComponents, featureEnabled } from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./backup-claims.js");
vi.mock("./features.js");
vi.mock("./gateways.js");
vi.mock("./platform-domain.js");
vi.mock("./service-namespace.js");

const digest = (n: number) => `sha256:${n.toString(16).repeat(64)}`;
const entry = (name: string, n: number) => ({
  chart: `reg.example:5000/charts/${name}`,
  version: "0.0.0-0123456789ab",
  digest: digest(n),
  signer: "s",
});
const lock = () => ({
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "kore-local-tls": entry("kore-local-tls", 1),
    "opa-authorizer": entry("opa-authorizer", 2),
  },
});

const platformOrder = fakeRepository({
  environment: fakeEnvironment({
    gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
  }),
  catalog: {
    components: [
      fakeComponent({
        name: "opa-authorizer",
        namespace: "opa",
        owner: "argocd",
      }),
      fakeComponent({
        name: "kore-local-tls",
        namespace: "cert",
        owner: "argocd",
      }),
    ],
  },
});

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
});

test("with the argocd-core-sync-waves flag on, the values list the argocd releases in the platform-up order, not the name order", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "argocd-core-sync-waves",
  );
  expect(chartDeliveryValues(platformOrder, lock()).releaseOrder).toEqual([
    "opa-authorizer",
    "kore-local-tls",
  ]);
});

test("with the argocd-core-sync-waves flag off the values carry no release order, so the delivery chart renders as it does today", () => {
  expect(chartDeliveryValues(platformOrder, lock())).not.toHaveProperty(
    "releaseOrder",
  );
});

test("with the argocd-core-sync-waves flag on, the values set the sync wave switch that orders the platform wildcard Certificate after its restored Secret", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "argocd-core-sync-waves",
  );
  expect(chartDeliveryValues(platformOrder, lock()).argocdCoreSyncWaves).toBe(
    true,
  );
});

test("with the argocd-core-sync-waves flag off the values carry no sync wave switch", () => {
  expect(chartDeliveryValues(platformOrder, lock())).not.toHaveProperty(
    "argocdCoreSyncWaves",
  );
});
