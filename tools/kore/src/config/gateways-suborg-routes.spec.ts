import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { externalGatewaySuborgRoutesErrors } from "./gateways-suborg-routes.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  externalGatewaySuborgRoutesFlag: "external-gateway-suborg-routes",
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

test("with external-gateway-suborg-routes on, the environment is refused, naming that flag, the overlay and the issue that removes the refusal", () => {
  flagsOn("external-gateway-suborg-routes");
  expect(externalGatewaySuborgRoutesErrors(environment)).toEqual([
    "environment vps turns on external-gateway-suborg-routes, which lets port 80 admit any HTTPRoute from a labelled namespace until the admission policy enforces; turn external-gateway-suborg-routes off in the vps overlay. Admission policy: limit port 80 of the external gateway to the redirect and solver routes (https://github.com/corekraft/kore/issues/4662) removes this refusal when it enforces",
  ]);
});

test("with external-gateway and service-listener-sets on and external-gateway-suborg-routes off, the environment is not refused, so the external-dns proof can turn them on", () => {
  flagsOn("external-gateway", "service-listener-sets");
  expect(externalGatewaySuborgRoutesErrors(environment)).toEqual([]);
});

test("with every flag off, the environment is not refused", () => {
  flagsOn();
  expect(externalGatewaySuborgRoutesErrors(environment)).toEqual([]);
});
