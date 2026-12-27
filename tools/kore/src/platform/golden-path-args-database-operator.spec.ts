import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "local",
  templateImages: {
    "static-frontend": {
      image: "ghcr.io/o/fe",
      digest: `sha256:${"1".repeat(64)}`,
    },
    "kotlin-bff": {
      image: "ghcr.io/o/bff",
      digest: `sha256:${"2".repeat(64)}`,
    },
  },
};

const goldenComponent = fakeComponent({ name: "kore-golden-path-delivery" });

test("with a database operator on the ingress values, the golden-path arguments pass its namespace and pod label, so the delivery passes them to each workload", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        ingress: {
          platformDomain: "kore.internal",
          gatewayClassName: "istio",
          databaseOperator: {
            namespace: "cnpg-system",
            podLabel: "cnpg.io/cluster",
          },
        },
      },
    },
    goldenComponent,
  );
  expect(args.slice(-4)).toEqual([
    "--set-string",
    "ingress.databaseOperator.namespace=cnpg-system",
    "--set-string",
    "ingress.databaseOperator.podLabel=cnpg.io/cluster",
  ]);
});

test("without a database operator, the golden-path arguments carry no databaseOperator argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      },
    },
    goldenComponent,
  );
  expect(args.some((arg) => arg.includes("databaseOperator"))).toBe(false);
});
