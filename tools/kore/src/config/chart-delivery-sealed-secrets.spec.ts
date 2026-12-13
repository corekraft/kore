import { beforeEach, expect, test, vi } from "vitest";
import { chartDeliveryValues } from "./chart-delivery.js";
import { enabledComponents } from "./features.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import { sealedSecretValues } from "./sealed-secret-delivery.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./sealed-secret-delivery.js");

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

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
  vi.mocked(sealedSecretValues).mockReturnValue({});
});

test("chartDeliveryValues asks the sealed secret delivery for the values of the repository it composes", () => {
  chartDeliveryValues(repository, lock());
  expect(sealedSecretValues).toHaveBeenCalledWith(repository);
});

test("chartDeliveryValues hands the sealed secret values over unchanged", () => {
  vi.mocked(sealedSecretValues).mockReturnValue({
    sealedSecretDelivery: {
      environment: "nonprod",
      repoURL: "https://github.com/corekraft/kore.git",
    },
    sealedSecretNamespaces: ["cert-manager", "kore-backup"],
  });
  expect(chartDeliveryValues(repository, lock())).toMatchObject({
    sealedSecretDelivery: {
      environment: "nonprod",
      repoURL: "https://github.com/corekraft/kore.git",
    },
    sealedSecretNamespaces: ["cert-manager", "kore-backup"],
  });
});

test("chartDeliveryValues adds no sealed secret key when the sealed secret delivery gives none", () => {
  const values = chartDeliveryValues(repository, lock());
  expect(values).not.toHaveProperty("sealedSecretDelivery");
  expect(values).not.toHaveProperty("sealedSecretNamespaces");
});
