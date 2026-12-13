import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const sha = "a".repeat(40);

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: sha,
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

const goldenComponent = fakeComponent({ name: "kore-golden-path-delivery" });

test("with followProof set, the golden-path arguments set the revision to the proof branch, so the sync follows it", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, followProof: "golden-path-databases" },
    },
    goldenComponent,
  );
  const at = args.indexOf("revision=proof/golden-path-databases");
  expect(args.slice(at - 1, at + 1)).toEqual([
    "--set-string",
    "revision=proof/golden-path-databases",
  ]);
  expect(args).not.toContain(`revision=${sha}`);
  expect(args).not.toContain("revision=main");
});

test("with followProof absent, the golden-path arguments keep the checked-out commit as the revision, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden },
    },
    goldenComponent,
  );
  const at = args.indexOf(`revision=${sha}`);
  expect(args.slice(at - 1, at + 1)).toEqual([
    "--set-string",
    `revision=${sha}`,
  ]);
  expect(args.some((arg) => arg.startsWith("revision=proof/"))).toBe(false);
});
