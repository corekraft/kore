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

const appImages = {
  undercurrent: {
    frontend: `ghcr.io/corekraft/undercurrent/frontend@sha256:${"3".repeat(64)}`,
    bff: `ghcr.io/corekraft/undercurrent/bff@sha256:${"4".repeat(64)}`,
  },
};

test("with one service in appImages, the golden-path arguments carry the appImages JSON as one set-json pair", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: { ...golden, appImages } },
    goldenComponent,
  );
  expect(args.join(" ")).toContain(
    `--set-json appImages=${JSON.stringify(appImages)}`,
  );
});

test("with no appImages, the golden-path arguments carry no appImages argument, so the flag-off render is unchanged", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: golden },
    goldenComponent,
  );
  expect(args.some((arg) => arg.startsWith("appImages="))).toBe(false);
});

test("with an empty appImages, the golden-path arguments carry no appImages argument", () => {
  const args = goldenPathArgs(
    { ...fakeRepository(), goldenPathDelivery: { ...golden, appImages: {} } },
    goldenComponent,
  );
  expect(args.some((arg) => arg.startsWith("appImages="))).toBe(false);
});
