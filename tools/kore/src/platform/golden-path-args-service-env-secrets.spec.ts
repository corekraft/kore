import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "local",
  templateImages: {},
  ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
};

const flag = "golden-path-service-env-secrets";

const argsFor = (values: object, flagOn = true) =>
  goldenPathArgs(
    {
      ...fakeRepository({ features: { [flag]: flagOn } }),
      goldenPathDelivery: { ...golden, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

const mentionsEnvSecrets = (args: string[]) =>
  args.some((arg) => arg.includes("goldenPathServiceEnvSecrets"));

test("with goldenPathServiceEnvSecrets in the values and the flag on, the arguments carry goldenPathServiceEnvSecrets=true, so the ApplicationSet passes envSecrets", () => {
  const args = argsFor({ goldenPathServiceEnvSecrets: true });
  expect(args).toContain("goldenPathServiceEnvSecrets=true");
  expect(args[args.indexOf("goldenPathServiceEnvSecrets=true") - 1]).toBe(
    "--set",
  );
});

test("without goldenPathServiceEnvSecrets in the values, the arguments carry no such argument, so the flag-off render is unchanged", () => {
  expect(mentionsEnvSecrets(argsFor({}))).toBe(false);
});

test("with the flag off in the environment, the arguments carry no such argument even if the values carry it", () => {
  expect(
    mentionsEnvSecrets(argsFor({ goldenPathServiceEnvSecrets: true }, false)),
  ).toBe(false);
});
