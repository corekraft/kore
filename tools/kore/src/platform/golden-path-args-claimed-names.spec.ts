import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "vps",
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

const claimedNames = { shop: ["shop.example.com"] };

test("with claimed names, the golden-path arguments carry the claimedNames JSON as one set-json pair", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: { ...golden, claimedNames } },
    goldenComponent,
  );
  expect(args.join(" ")).toContain(
    `--set-json claimedNames=${JSON.stringify(claimedNames)}`,
  );
});

test("with no claimed names, the golden-path arguments carry no claimedNames argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: golden },
    goldenComponent,
  );
  expect(args.some((arg) => arg.startsWith("claimedNames="))).toBe(false);
});

test("with an empty claimedNames map, the golden-path arguments carry no claimedNames argument", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, claimedNames: {} },
    },
    goldenComponent,
  );
  expect(args.some((arg) => arg.startsWith("claimedNames="))).toBe(false);
});
