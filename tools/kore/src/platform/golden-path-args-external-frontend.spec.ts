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

test("with goldenPathExternalFrontend on, the golden-path arguments end with the flag, so the delivery passes it to each workload", () => {
  const off = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: golden },
    goldenComponent,
  );
  const on = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, goldenPathExternalFrontend: true },
    },
    goldenComponent,
  );
  expect(on).toEqual([...off, "--set", "goldenPathExternalFrontend=true"]);
});

test("with goldenPathExternalFrontend absent, the golden-path arguments carry no external-frontend argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: golden },
    goldenComponent,
  );
  expect(args.some((arg) => arg.includes("goldenPathExternalFrontend"))).toBe(
    false,
  );
});
