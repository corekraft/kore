import { beforeEach, expect, test, vi } from "vitest";
import { acmeDns01Values } from "./acme-dns01.js";
import { featureEnabled } from "./features.js";
import { runTimeDomain } from "./run-time-domain.js";
import type { Environment } from "./types.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  acmeDns01Flag: "acme-dns01",
}));
vi.mock("./run-time-domain.js", () => ({
  runTimeDomain: vi.fn(),
  overlayDeclaresRealDomain: vi.fn(),
  platformDomainVariable: "KORE_PLATFORM_DOMAIN",
}));

const exampleDomain = "example.com";

const managed: Environment = {
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
  registry: { address: "10.43.0.50:5000" },
  platform: { domain: "kore.internal", organizationId: "platform" },
  secrets: { storeName: "platform-secrets", sourceNamespace: "external" },
  telemetry: { otlpEndpoint: "http://otel-collector.observability.svc:4318" },
  features: { "acme-dns01": true },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(runTimeDomain).mockImplementation((environment, env) =>
    environment.provider === "managed"
      ? env.KORE_PLATFORM_DOMAIN || undefined
      : undefined,
  );
});

test("the values of the platform certificate hold the zone, the suborg list and the foreign names that the Helm arguments carry", () => {
  expect(
    acmeDns01Values(
      managed,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: exampleDomain },
      ["reference"],
      ["shop.example.org"],
    ),
  ).toEqual({
    zone: exampleDomain,
    solverZone: exampleDomain,
    suborgs: ["platform", "reference"],
    foreignNames: ["shop.example.org"],
  });
});

test("the values leave out the foreign names when there are none, as the Helm arguments do", () => {
  expect(
    acmeDns01Values(
      managed,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: exampleDomain },
      [],
      [],
    ),
  ).toEqual({
    zone: exampleDomain,
    solverZone: exampleDomain,
    suborgs: ["platform"],
  });
});

test("no component other than the platform certificate has acme values, even with the flag on", () => {
  expect(
    acmeDns01Values(
      managed,
      "kore-platform-config",
      { KORE_PLATFORM_DOMAIN: exampleDomain },
      ["reference"],
      ["shop.example.org"],
    ),
  ).toBeUndefined();
  expect(
    acmeDns01Values(
      managed,
      "cert-manager",
      { KORE_PLATFORM_DOMAIN: exampleDomain },
      [],
      [],
    ),
  ).toBeUndefined();
});

test("with the flag off, the platform certificate has no acme values", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    acmeDns01Values(
      managed,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: exampleDomain },
      ["reference"],
      ["shop.example.org"],
    ),
  ).toBeUndefined();
});

test("the platform certificate's values refuse the placeholder domain, naming the variable, as the Helm arguments do", () => {
  expect(() => acmeDns01Values(managed, "kore-local-tls", {}, [], [])).toThrow(
    /set KORE_PLATFORM_DOMAIN/,
  );
});
