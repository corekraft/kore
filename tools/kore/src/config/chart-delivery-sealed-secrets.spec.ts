import { beforeEach, expect, test, vi } from "vitest";
import { chartDeliveryValues } from "./chart-delivery.js";
import { enabledComponents, featureEnabled } from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./features.js");
vi.mock("./platform-domain.js");

const sealedSecretDelivery = {
  repoURL: "https://github.com/corekraft/kore.git",
  namespaces: ["cert-manager", "kore-backup"],
};

const digest = `sha256:${"a".repeat(64)}`;

const lock = () => ({
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "kore-local-tls": {
      chart: "reg.example:5000/charts/kore-local-tls",
      version: "0.0.0-0123456789ab",
      digest,
      signer: "s",
    },
  },
});

function repositoryWith(block: typeof sealedSecretDelivery | undefined) {
  return fakeRepository({
    environment: fakeEnvironment({
      name: "nonprod",
      ...(block === undefined ? {} : { sealedSecretDelivery: block }),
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
}

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "sealed-secret-delivery",
  );
});

test("with sealed-secret-delivery off, the values carry no sealed secret delivery and no namespace list", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const values = chartDeliveryValues(
    repositoryWith(sealedSecretDelivery),
    lock(),
  );
  expect(values).not.toHaveProperty("sealedSecretDelivery");
  expect(values).not.toHaveProperty("sealedSecretNamespaces");
});

test("with sealed-secret-delivery on, the values hand over the environment name, its repository URL and its namespaces by name", () => {
  const values = chartDeliveryValues(
    repositoryWith(sealedSecretDelivery),
    lock(),
  );
  expect(values).toMatchObject({
    sealedSecretDelivery: {
      environment: "nonprod",
      repoURL: "https://github.com/corekraft/kore.git",
    },
    sealedSecretNamespaces: ["cert-manager", "kore-backup"],
  });
});

test("with sealed-secret-delivery on and no sealedSecretDelivery block in the environment, the values are refused with the key to add", () => {
  const repository = fakeRepository({
    environment: fakeEnvironment({ name: "nonprod" }),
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
  expect(() => chartDeliveryValues(repository, lock())).toThrow(
    "sealedSecretDelivery in infra/environments/nonprod/environment.yaml",
  );
});
