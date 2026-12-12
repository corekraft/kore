import { beforeEach, expect, test, vi } from "vitest";
import { chartDeliveryValues } from "./chart-delivery.js";
import {
  enabledComponents,
  featureEnabled,
  gatewayClassName,
} from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./gateways.js");
vi.mock("./service-namespace.js");
vi.mock("./backup-claims.js");

const digest = (n: number) => `sha256:${n.toString(16).repeat(64)}`;
const repository = fakeRepository({
  environment: fakeEnvironment(),
  catalog: {
    components: [
      fakeComponent({
        name: "kore-local-tls",
        namespace: "cert",
        owner: "argocd",
      }),
    ],
  },
});
const lock = {
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "kore-local-tls": {
      chart: "reg.example:5000/charts/kore-local-tls",
      version: "0.0.0-0123456789ab",
      digest: digest(1),
      signer: "s",
    },
  },
};

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(gatewayClassName).mockReturnValue("istio");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
});

test("with external-gateway-suborg-routes on the values carry externalGatewayAdmission, so the AppProject admits the admission constraint kind", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "external-gateway-suborg-routes",
  );
  expect(chartDeliveryValues(repository, lock)).toMatchObject({
    externalGatewayAdmission: true,
  });
});

test("with external-gateway-suborg-routes off the values carry no externalGatewayAdmission, so the AppProject is unchanged", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(chartDeliveryValues(repository, lock)).not.toHaveProperty(
    "externalGatewayAdmission",
  );
});
