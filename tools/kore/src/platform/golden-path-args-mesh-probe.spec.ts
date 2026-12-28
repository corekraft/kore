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

test("with a mesh probe address on the ingress values, the golden-path arguments pass it, so the delivery passes it to each workload", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        ingress: {
          platformDomain: "kore.internal",
          gatewayClassName: "istio",
          meshProbeCIDR: "169.254.7.127/32",
        },
      },
    },
    goldenComponent,
  );
  expect(args.slice(-2)).toEqual([
    "--set-string",
    "ingress.meshProbeCIDR=169.254.7.127/32",
  ]);
});

test("without a mesh probe address, the golden-path arguments carry no meshProbeCIDR argument, so the flag-off render is unchanged", () => {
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
  expect(args.some((arg) => arg.includes("meshProbeCIDR"))).toBe(false);
});
