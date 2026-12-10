import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { externalGatewayListenerSetsErrors } from "./external-gateway-listener-sets.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  externalGatewayFlag: "external-gateway",
  serviceListenerSetsFlag: "service-listener-sets",
}));

const environment = fakeEnvironment({ name: "vps" });

function flagsOn(...on: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    on.includes(flag),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

test("with external-gateway and service-listener-sets both on, the environment is refused, naming both flags, the overlay and the issue that removes the refusal", () => {
  flagsOn("external-gateway", "service-listener-sets");
  expect(externalGatewayListenerSetsErrors(environment)).toEqual([
    "environment vps turns on external-gateway and service-listener-sets together, which lets port 80 admit any HTTPRoute from a labelled namespace until the admission policy enforces; turn one of the two flags off in the vps overlay. Admission policy: limit port 80 of the external gateway to the redirect and solver routes (https://github.com/corekraft/kore/issues/4662) removes this refusal when it enforces",
  ]);
});

test("with only external-gateway on, the environment is not refused", () => {
  flagsOn("external-gateway");
  expect(externalGatewayListenerSetsErrors(environment)).toEqual([]);
});

test("with only service-listener-sets on, the environment is not refused", () => {
  flagsOn("service-listener-sets");
  expect(externalGatewayListenerSetsErrors(environment)).toEqual([]);
});

test("with both flags off, the environment is not refused", () => {
  flagsOn();
  expect(externalGatewayListenerSetsErrors(environment)).toEqual([]);
});
