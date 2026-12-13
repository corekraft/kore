import { beforeEach, expect, test, vi } from "vitest";
import type { ChartDeliveryValues } from "./chart-delivery.js";
import { featureEnabled } from "./features.js";
import {
  sealedSecretDeliveryArgs,
  sealedSecretValues,
} from "./sealed-secret-delivery.js";
import { fakeEnvironment, fakeRepository } from "./config-support.js";

vi.mock("./features.js");

const declared = {
  repoURL: "https://github.com/corekraft/kore.git",
  namespaces: ["cert-manager", "kore-backup"],
};

const repositoryWith = (block?: typeof declared) =>
  fakeRepository({
    environment: fakeEnvironment({
      name: "nonprod",
      ...(block === undefined ? {} : { sealedSecretDelivery: block }),
    }),
  });

const delivery: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("with sealed-secret-delivery off, sealedSecretValues gives no delivery and no namespace list", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(sealedSecretValues(repositoryWith(declared))).toEqual({});
});

test("with sealed-secret-delivery on, sealedSecretValues names the environment, the repository URL and the namespaces in the order declared", () => {
  expect(sealedSecretValues(repositoryWith(declared))).toEqual({
    sealedSecretDelivery: {
      environment: "nonprod",
      repoURL: "https://github.com/corekraft/kore.git",
    },
    sealedSecretNamespaces: ["cert-manager", "kore-backup"],
  });
});

test("with sealed-secret-delivery on, sealedSecretValues hands over a copy of the namespaces, so a later change to the declaration does not reach the values", () => {
  const block = {
    repoURL: "https://github.com/corekraft/kore.git",
    namespaces: ["cert-manager"],
  };
  const values = sealedSecretValues(repositoryWith(block));
  block.namespaces.push("kore-backup");
  expect(values.sealedSecretNamespaces).toEqual(["cert-manager"]);
});

test("with sealed-secret-delivery on and no sealedSecretDelivery block, sealedSecretValues refuses and names the file and the key to add", () => {
  expect(() => sealedSecretValues(repositoryWith())).toThrow(
    "sealedSecretDelivery in infra/environments/nonprod/environment.yaml must name the platform repository and the namespaces that hold SealedSecret files, because sealed-secret-delivery is on; add the block or turn sealed-secret-delivery off",
  );
});

test("sealedSecretDeliveryArgs passes the delivery and the namespaces to the chart as JSON, so the chart renders its one Application", () => {
  expect(
    sealedSecretDeliveryArgs({
      ...delivery,
      sealedSecretDelivery: {
        environment: "nonprod",
        repoURL: "https://github.com/corekraft/kore.git",
      },
      sealedSecretNamespaces: ["cert-manager", "kore-backup"],
    }),
  ).toEqual([
    "--set-json",
    'sealedSecretDelivery={"environment":"nonprod","repoURL":"https://github.com/corekraft/kore.git"}',
    "--set-json",
    'sealedSecretNamespaces=["cert-manager","kore-backup"]',
  ]);
});

test("sealedSecretDeliveryArgs gives no arguments while the delivery or the namespaces are absent, so the flag-off render is unchanged", () => {
  expect(sealedSecretDeliveryArgs(delivery)).toEqual([]);
  expect(
    sealedSecretDeliveryArgs({
      ...delivery,
      sealedSecretDelivery: {
        environment: "nonprod",
        repoURL: "https://github.com/corekraft/kore.git",
      },
    }),
  ).toEqual([]);
});
