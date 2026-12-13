import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
  templateImages: {},
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const argsFor = (values: object, flagOn = true) =>
  goldenPathArgs(
    {
      ...fakeRepository({ features: { "app-image-ghcr-pull": flagOn } }),
      goldenPathDelivery: { ...golden, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

test("with appImageGhcrPull in the values, the arguments carry appImageGhcrPull=true, so each Application pulls from ghcr.io", () => {
  const args = argsFor({ appDelivery: true, appImageGhcrPull: true });
  expect(args).toContain("appImageGhcrPull=true");
  expect(args[args.indexOf("appImageGhcrPull=true") - 1]).toBe("--set");
});

test("without appImageGhcrPull in the values, the arguments carry no appImageGhcrPull argument, so the flag-off render is unchanged", () => {
  expect(
    argsFor({ appDelivery: true }).some((arg) =>
      arg.includes("appImageGhcrPull"),
    ),
  ).toBe(false);
});

test("with appImageGhcrPull false in the values, the arguments carry no appImageGhcrPull argument", () => {
  expect(
    argsFor({ appDelivery: true, appImageGhcrPull: false }).some((arg) =>
      arg.includes("appImageGhcrPull"),
    ),
  ).toBe(false);
});

test("with app-image-ghcr-pull off in the environment, the arguments carry no appImageGhcrPull argument even if the values carry it", () => {
  expect(
    argsFor({ appDelivery: true, appImageGhcrPull: true }, false).some((arg) =>
      arg.includes("appImageGhcrPull"),
    ),
  ).toBe(false);
});
