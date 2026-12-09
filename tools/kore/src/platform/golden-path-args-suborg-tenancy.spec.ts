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

test("with suborgTenancy on, the golden-path arguments carry the suborgTenancy pair, so the sync renders the per-environment records", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, suborgTenancy: true },
    },
    goldenComponent,
  );
  expect(args.slice(-2)).toEqual(["--set", "suborgTenancy=true"]);
});

test("with suborgTenancy off, the golden-path arguments carry no suborgTenancy argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, suborgTenancy: false },
    },
    goldenComponent,
  );
  expect(args.some((arg) => arg.includes("suborgTenancy"))).toBe(false);
});
