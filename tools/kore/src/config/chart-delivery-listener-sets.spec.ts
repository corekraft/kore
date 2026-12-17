import { beforeEach, expect, test, vi } from "vitest";
import { chartDeliveryValues } from "./chart-delivery.js";
import { platformOwnedClaims } from "./backup-claims.js";
import { externalGateway, internalGateway } from "./gateways.js";
import {
  enabledComponents,
  featureEnabled,
  gatewayClassName,
} from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import { sealedSecretValues } from "./sealed-secret-delivery.js";
import { serviceNamespace } from "./service-namespace.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./backup-claims.js");
vi.mock("./gateways.js");
vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./sealed-secret-delivery.js");
vi.mock("./service-namespace.js");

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
      fakeComponent({
        name: "opa-authorizer",
        namespace: "opa",
        owner: "argocd",
      }),
    ],
  },
});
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

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(gatewayClassName).mockReturnValue("istio");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
  vi.mocked(platformOwnedClaims).mockReturnValue([]);
  vi.mocked(externalGateway).mockReturnValue(undefined);
  vi.mocked(internalGateway).mockReturnValue({
    name: "internal",
    namespace: "gateways",
  } as ReturnType<typeof internalGateway>);
  vi.mocked(sealedSecretValues).mockReturnValue({});
  vi.mocked(serviceNamespace).mockReturnValue("kore-services");
});

test("with service-listener-sets on the values carry listenerSetHostnameOwnership, so the AppProject admits the listener-set constraint kind; off they carry none, so the project is unchanged", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "service-listener-sets",
  );
  try {
    expect(chartDeliveryValues(repository, lock())).toMatchObject({
      listenerSetHostnameOwnership: true,
    });
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
  expect(chartDeliveryValues(repository, lock())).not.toHaveProperty(
    "listenerSetHostnameOwnership",
  );
});
