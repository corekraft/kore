import { expect, test } from "vitest";
import { goldenPathArgs } from "./golden-path-args.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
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

function argsWith(extra: Record<string, unknown>) {
  return goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: { ...golden, ...extra } },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );
}

test("with heldServices, the arguments pass the names as a JSON array, so the chart holds the record back", () => {
  const args = argsWith({ heldServices: ["lanes"] });
  const value = 'heldServices=["lanes"]';

  expect(args[args.indexOf(value) - 1]).toBe("--set-json");
});

test("without heldServices, the arguments carry no heldServices argument, so the render is unchanged", () => {
  expect(argsWith({}).some((arg) => arg.includes("heldServices"))).toBe(false);
});
