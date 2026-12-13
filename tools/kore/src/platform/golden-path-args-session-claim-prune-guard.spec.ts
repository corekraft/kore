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

const flag = "golden-path-session-claim-prune-guard";

const argsFor = (values: object, flagOn = true) =>
  goldenPathArgs(
    {
      ...fakeRepository({ features: { [flag]: flagOn } }),
      goldenPathDelivery: { ...golden, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

const mentionsGuard = (args: string[]) =>
  args.some((arg) => arg.includes("goldenPathSessionClaimPruneGuard"));

test("with goldenPathSessionClaimPruneGuard in the values and the flag on, the arguments carry goldenPathSessionClaimPruneGuard=true, so the ApplicationSet turns the guard on", () => {
  const args = argsFor({ goldenPathSessionClaimPruneGuard: true });
  expect(args).toContain("goldenPathSessionClaimPruneGuard=true");
  expect(args[args.indexOf("goldenPathSessionClaimPruneGuard=true") - 1]).toBe(
    "--set",
  );
});

test("without goldenPathSessionClaimPruneGuard in the values, the arguments carry no such argument, so the flag-off render is unchanged", () => {
  expect(mentionsGuard(argsFor({}))).toBe(false);
});

test("with goldenPathSessionClaimPruneGuard false in the values, the arguments carry no such argument", () => {
  expect(
    mentionsGuard(argsFor({ goldenPathSessionClaimPruneGuard: false })),
  ).toBe(false);
});

test("with the flag off in the environment, the arguments carry no such argument even if the values carry it", () => {
  expect(
    mentionsGuard(argsFor({ goldenPathSessionClaimPruneGuard: true }, false)),
  ).toBe(false);
});
