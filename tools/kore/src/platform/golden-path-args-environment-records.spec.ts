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

const argsFor = (values: object) =>
  goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: { ...golden, ...values },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

test("with environmentRecordsPath in the values, the arguments carry it as a string, so the chart reads the records folder", () => {
  const args = argsFor({
    environmentRecordsPath: "infra/environments/nonprod/records",
  });
  const at = args.indexOf(
    "environmentRecordsPath=infra/environments/nonprod/records",
  );
  expect(at).toBeGreaterThan(0);
  expect(args[at - 1]).toBe("--set-string");
});

test("without environmentRecordsPath in the values, the arguments carry no environmentRecordsPath, so the render is unchanged", () => {
  expect(
    argsFor({}).some((arg) => arg.includes("environmentRecordsPath")),
  ).toBe(false);
});

test("with environmentRecordsPath for prod, kore refuses the values and names the way out", () => {
  expect(() =>
    argsFor({
      environment: "prod",
      environmentRecordsPath: "infra/environments/prod/records",
    }),
  ).toThrow(
    "environmentRecordsPath is refused for prod: prod reads only infra/services. Remove environmentRecordsPath from the golden-path values, or render local or nonprod.",
  );
});
