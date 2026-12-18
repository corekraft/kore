import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { suborgDeliveryArgs } from "./suborg-delivery-args.js";
import type { Repository } from "./types.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  platformRecoveryHoldFlag: "platform-recovery-hold",
  suborgDeliveryProjectFlag: "suborg-delivery-project",
}));

const repoURL = "https://github.com/corekraft/kore.git";

function repository(
  composed: boolean,
): Pick<Repository, "environment" | "suborgDelivery"> {
  return {
    environment: fakeEnvironment(),
    suborgDelivery: composed ? { repoURL } : undefined,
  };
}

function flagsOn(...flags: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    flags.includes(flag),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  flagsOn("suborg-delivery-project");
});

test("with suborg-delivery-project off the platform-apis chart takes no repository URL", () => {
  flagsOn();
  expect(
    suborgDeliveryArgs(repository(true), "kore-platform-apis"),
  ).toStrictEqual([]);
});

test("with suborg-delivery-project on the platform-apis chart takes the composed Kore repository URL", () => {
  expect(
    suborgDeliveryArgs(repository(true), "kore-platform-apis"),
  ).toStrictEqual(["--set-string", `suborgDelivery.repoURL=${repoURL}`]);
});

test("only the platform-apis chart takes the repository URL, not any other component", () => {
  expect(
    suborgDeliveryArgs(repository(true), "kore-golden-path-delivery"),
  ).toStrictEqual([]);
});

test("with the flag on but no URL composed, no URL is passed, so the chart refuses to render naming the field", () => {
  expect(
    suborgDeliveryArgs(repository(false), "kore-platform-apis"),
  ).toStrictEqual([]);
});

test("with platform-recovery-hold on the platform-apis chart takes maintenanceHold=true, so each suborg AppProject is held", () => {
  flagsOn("suborg-delivery-project", "platform-recovery-hold");
  expect(
    suborgDeliveryArgs(repository(true), "kore-platform-apis"),
  ).toStrictEqual([
    "--set-string",
    `suborgDelivery.repoURL=${repoURL}`,
    "--set",
    "maintenanceHold=true",
  ]);
});

test("with platform-recovery-hold off the platform-apis chart takes no maintenanceHold value, so its render is unchanged", () => {
  flagsOn("suborg-delivery-project");
  expect(
    suborgDeliveryArgs(repository(true), "kore-platform-apis"),
  ).toStrictEqual(["--set-string", `suborgDelivery.repoURL=${repoURL}`]);
});

test("only the platform-apis chart takes maintenanceHold, not any other component, while platform-recovery-hold is on", () => {
  flagsOn("platform-recovery-hold");
  expect(
    suborgDeliveryArgs(repository(true), "kore-golden-path-delivery"),
  ).toStrictEqual([]);
});
