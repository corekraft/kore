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

const digest = (n: number) => `sha256:${n.toString(16).repeat(64)}`;
const repository = fakeRepository({
  environment: fakeEnvironment({
    gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
  }),
  catalog: {
    components: [
      fakeComponent({ name: "kore-image-policy", namespace: "kore-system" }),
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
});

test("with signin-test-user-proof on the values carry signinTestUserGuard, so the AppProject admits the guard kind; off they carry none, so the project is unchanged", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "signin-test-user-proof",
  );
  try {
    expect(chartDeliveryValues(repository, lock())).toMatchObject({
      signinTestUserGuard: true,
    });
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
  expect(chartDeliveryValues(repository, lock())).not.toHaveProperty(
    "signinTestUserGuard",
  );
});
