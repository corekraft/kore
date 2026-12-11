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

const onlyMirror = (_environment: unknown, flag: string) =>
  flag === "postgresql-image-mirror";

const mirror = "ghcr.io/corekraft/kore/mirror";
const repository = fakeRepository({
  environment: fakeEnvironment({
    gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
  }),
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
const mirrored = {
  ...repository,
  environment: { ...repository.environment, platformMirror: mirror },
};
const lock = {
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "kore-local-tls": {
      chart: "reg.example:5000/charts/kore-local-tls",
      version: "0.0.0-0123456789ab",
      digest: `sha256:${"1".repeat(64)}`,
      signer: "s",
    },
  },
};

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(gatewayClassName).mockReturnValue("istio");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
});

test("with postgresql-image-mirror on and the overlay naming a platformMirror, the values carry the mirror the PostgreSQL API's Application takes", () => {
  vi.mocked(featureEnabled).mockImplementation(onlyMirror);
  expect(chartDeliveryValues(mirrored, lock)).toMatchObject({
    platformMirror: mirror,
  });
});

test("with postgresql-image-mirror off the values carry no platform mirror, even when the overlay names one", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(chartDeliveryValues(mirrored, lock)).not.toHaveProperty(
    "platformMirror",
  );
});

test("with postgresql-image-mirror on but no platformMirror in the overlay, the values carry no platform mirror", () => {
  vi.mocked(featureEnabled).mockImplementation(onlyMirror);
  expect(chartDeliveryValues(repository, lock)).not.toHaveProperty(
    "platformMirror",
  );
});
