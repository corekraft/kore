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
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const goldenComponent = fakeComponent({ name: "kore-golden-path-delivery" });

test("with a registry address, the golden-path arguments pass it after the appDelivery pair, so each Application's release repository is that registry", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        appDelivery: true,
        registryAddress: "registry.kore.internal:5000",
      },
    },
    goldenComponent,
  );
  expect(args.slice(-4)).toEqual([
    "--set",
    "appDelivery=true",
    "--set-string",
    "registryAddress=registry.kore.internal:5000",
  ]);
});

test("without a registry address, the golden-path arguments carry no registryAddress argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, appDelivery: false },
    },
    goldenComponent,
  );
  expect(args.some((arg) => arg.includes("registryAddress"))).toBe(false);
});
