import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { fields, errors } from "./gateways-route-external-parent.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  appRouteExternalParentFlag: "app-route-external-parent",
}));

const external = {
  namespace: "kore-system",
  name: "kore-gateway-external",
  port: 443,
  issuer: "letsencrypt-staging",
};

const internal = {
  namespace: "kore-system",
  name: "kore-gateway",
  port: 443,
  issuer: "kore-local-ca",
};

const withExternal = fakeEnvironment({
  name: "nonprod",
  gateways: { internal, external },
});

const withoutExternal = fakeEnvironment({
  name: "nonprod",
  gateways: { internal },
});

beforeEach(() => {
  vi.resetAllMocks();
});

test("with app-route-external-parent on, the delivery chart's shared Gateway values carry the external Gateway name and namespace, so each shared route names it as a parent", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(fields(withExternal, "kore-golden-path-delivery")).toEqual([
    ["externalParent.name", "kore-gateway-external"],
    ["externalParent.namespace", "kore-system"],
  ]);
});

test("with app-route-external-parent off, the delivery chart is handed nothing, so its render is unchanged", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(fields(withExternal, "kore-golden-path-delivery")).toEqual([]);
});

test("the external parent is handed only to the delivery chart, never to another component", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(fields(withExternal, "kore-platform-apis")).toEqual([]);
});

test("app-route-external-parent on with no external Gateway is refused, naming the overlay to fix", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(errors(withoutExternal)).toEqual([
    "app-route-external-parent is on in environment nonprod, which declares no gateways.external for the shared route to name as a parent; add gateways.external with name, namespace, port and issuer to the nonprod overlay, for example kore-gateway-external in kore-system on port 443, or turn app-route-external-parent off",
  ]);
});

test("app-route-external-parent on with an external Gateway is accepted", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(errors(withExternal)).toEqual([]);
});

test("app-route-external-parent off is accepted with no external Gateway", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(errors(withoutExternal)).toEqual([]);
});
