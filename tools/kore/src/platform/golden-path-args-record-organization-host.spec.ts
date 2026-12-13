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

const argsFor = (ingress: object) =>
  goldenPathArgs(
    {
      ...fakeRepository(),
      goldenPathDelivery: {
        ...golden,
        ingress: { ...golden.ingress, ...ingress },
      },
    },
    fakeComponent({ name: "kore-golden-path-delivery" }),
  );

test("with the record organization host off, the arguments pass the platform organization and a false boolean, so the host takes the platform organization", () => {
  const args = argsFor({
    recordOrganizationHost: false,
    platformOrganization: "platform",
  });
  expect(args).toContain("ingress.recordOrganizationHost=false");
  expect(args).toContain("ingress.platformOrganization=platform");
  expect(args[args.indexOf("ingress.recordOrganizationHost=false") - 1]).toBe(
    "--set",
  );
  expect(args[args.indexOf("ingress.platformOrganization=platform") - 1]).toBe(
    "--set-string",
  );
});

test("with the record organization host on, the arguments pass a true boolean, so the host keeps the record organization", () => {
  const args = argsFor({
    recordOrganizationHost: true,
    platformOrganization: "platform",
  });
  expect(args).toContain("ingress.recordOrganizationHost=true");
  expect(args[args.indexOf("ingress.recordOrganizationHost=true") - 1]).toBe(
    "--set",
  );
});

test("with no record organization host values, the arguments pass neither, so the chart default stays", () => {
  expect(argsFor({}).join(" ")).not.toMatch(
    /recordOrganizationHost|platformOrganization/,
  );
});
