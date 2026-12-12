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

test("with followMain on, the golden-path arguments set the revision to main, so the sync follows main", () => {
  const args = goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, followMain: true },
    },
    goldenComponent,
  );
  const at = args.indexOf("revision=main");
  expect(args.slice(at - 1, at + 1)).toEqual(["--set-string", "revision=main"]);
  expect(args).not.toContain(`revision=${sha}`);
});

test("with followMain off, the golden-path arguments set the checked-out commit as the revision, so the flag-off render is unchanged", () => {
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
  expect(args).not.toContain("revision=main");
});
