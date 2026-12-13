import { expect, test } from "vitest";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { goldenPathArgs } from "./golden-path-args.js";

const golden = {
  repoURL: "https://github.com/corekraft/kore.git",
  revision: "a".repeat(40),
  environment: "nonprod",
  templateImages: {},
  ingress: {
    platformDomain: "nonprod.corekraft.ca",
    gatewayClassName: "agentgateway",
  },
};

const argsFor = (
  features: Record<string, boolean>,
  ingress: object = {
    recordOrganizationHost: false,
    platformOrganization: "platform",
  },
) =>
  goldenPathArgs(
    {
      ...fakeRepository({ features }),
      goldenPathDelivery: {
        ...golden,
        ingress: { ...golden.ingress, ...ingress },
      },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

const hostArgs = /recordOrganizationHost|platformOrganization/;

test("with app-host-platform-organization off, the arguments carry neither host value, so the host keeps the record organization", () => {
  expect(
    argsFor({ "app-host-platform-organization": false }).join(" "),
  ).not.toMatch(hostArgs);
});

test("with app-host-platform-organization absent, the arguments carry neither host value", () => {
  expect(argsFor({}).join(" ")).not.toMatch(hostArgs);
});

test("with app-host-platform-organization on, the arguments pass a false boolean and the platform organization, so the host takes the platform organization", () => {
  const args = argsFor({ "app-host-platform-organization": true });
  const flag = args.indexOf("ingress.recordOrganizationHost=false");
  const organization = args.indexOf("ingress.platformOrganization=platform");
  expect(args[flag - 1]).toBe("--set");
  expect(args[organization - 1]).toBe("--set-string");
});

test("with app-host-platform-organization on and the record organization host on, the arguments pass a true boolean", () => {
  const args = argsFor(
    { "app-host-platform-organization": true },
    { recordOrganizationHost: true, platformOrganization: "platform" },
  );
  expect(args).toContain("ingress.recordOrganizationHost=true");
});

test("with app-host-platform-organization on and no host values in the ingress, the arguments carry neither", () => {
  expect(
    argsFor({ "app-host-platform-organization": true }, {}).join(" "),
  ).not.toMatch(hostArgs);
});
