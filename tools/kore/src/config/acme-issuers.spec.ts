import { beforeEach, expect, test, vi } from "vitest";
import {
  acmeCertificateIssuer,
  acmeIssuersErrors,
  externalGatewayAcmeIssuersErrors,
} from "./acme-issuers.js";
import { appliedFlags } from "./flag-manifest.js";
import { featureEnabled } from "./features.js";
import { committedEnvironment } from "./provider.js";
import { overlayDeclaresRealDomain, runTimeDomain } from "./run-time-domain.js";
import type { Environment, FlagManifest } from "./types.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  acmeIssuersFlag: "acme-issuers",
  externalGatewayFlag: "external-gateway",
}));
vi.mock("./flag-manifest.js", () => ({ appliedFlags: vi.fn() }));
vi.mock("./provider.js", () => ({ committedEnvironment: vi.fn() }));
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
  features: { "acme-issuers": true },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(committedEnvironment).mockImplementation(
    (environment) => environment.name,
  );
  vi.mocked(runTimeDomain).mockImplementation((environment, env) =>
    environment.provider === "managed"
      ? env.KORE_PLATFORM_DOMAIN || undefined
      : undefined,
  );
});

test("every ACME certificate names the staging issuer, whatever the flags are, until acme-production exists", () => {
  expect(acmeCertificateIssuer()).toBe("letsencrypt-staging");
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(acmeCertificateIssuer()).toBe("letsencrypt-staging");
});

test("with the acme-issuers flag off, the placeholder domain is not refused", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(acmeIssuersErrors(managed, {})).toEqual([]);
});

test("on the managed environment with the placeholder domain in force, the flag refuses naming the placeholder domain, the variable and the fix", () => {
  expect(acmeIssuersErrors(managed, {})).toEqual([
    "environment vps turns on acme-issuers, which needs the platform domain: the overlay holds the placeholder kore.internal; set KORE_PLATFORM_DOMAIN in the shell that runs kore to the platform domain, or turn acme-issuers off",
  ]);
});

test("with the run-time domain set, the flag has no error", () => {
  expect(
    acmeIssuersErrors(managed, { KORE_PLATFORM_DOMAIN: exampleDomain }),
  ).toEqual([]);
});

const nonprodOverlay: Environment = {
  ...managed,
  name: "nonprod",
  platform: { domain: "nonprod.corekraft.ca", organizationId: "platform" },
};

test("with acme-issuers on and no run-time domain, an overlay that declares a real domain has no error", () => {
  vi.mocked(overlayDeclaresRealDomain).mockReturnValue(true);
  expect(acmeIssuersErrors(nonprodOverlay, {})).toEqual([]);
});

test("with acme-issuers on and no run-time domain, an overlay that still holds the placeholder kore.internal refuses naming the placeholder", () => {
  vi.mocked(overlayDeclaresRealDomain).mockReturnValue(false);
  expect(acmeIssuersErrors(managed, {})).toEqual([
    "environment vps turns on acme-issuers, which needs the platform domain: the overlay holds the placeholder kore.internal; set KORE_PLATFORM_DOMAIN in the shell that runs kore to the platform domain, or turn acme-issuers off",
  ]);
});

test("with acme-issuers on and no run-time domain, an overlay whose platform domain is empty refuses saying the overlay declares no platform domain", () => {
  vi.mocked(overlayDeclaresRealDomain).mockReturnValue(false);
  expect(
    acmeIssuersErrors(
      { ...managed, platform: { domain: "", organizationId: "platform" } },
      {},
    ),
  ).toEqual([
    "environment vps turns on acme-issuers, which needs the platform domain: the overlay declares no platform domain; set KORE_PLATFORM_DOMAIN in the shell that runs kore to the platform domain, or turn acme-issuers off",
  ]);
});

test("with acme-issuers off, an overlay with no real domain has no error", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(overlayDeclaresRealDomain).mockReturnValue(false);
  expect(acmeIssuersErrors(managed, {})).toEqual([]);
});

const flags: FlagManifest = { flags: [] };

function flagsOn(...on: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    on.includes(flag),
  );
}

function acmeIssuersAppliesOnlyToVps(): void {
  vi.mocked(appliedFlags).mockImplementation((_manifest, name) =>
    name === "vps"
      ? ["external-gateway", "acme-issuers"]
      : ["external-gateway"],
  );
}

test("with external-gateway on where acme-issuers applies and acme-issuers off, the check fails naming both flags and the fix", () => {
  flagsOn("external-gateway");
  acmeIssuersAppliesOnlyToVps();
  expect(externalGatewayAcmeIssuersErrors(managed, flags)).toEqual([
    'environment vps turns on external-gateway, which needs acme-issuers, but acme-issuers is off there; set "acme-issuers": true in the vps overlay, or turn external-gateway off (ADR 0157)',
  ]);
});

test("the check asks the manifest where acme-issuers applies, by the environment the overlay's flags read, rather than a hardcoded environment", () => {
  flagsOn("external-gateway");
  acmeIssuersAppliesOnlyToVps();
  vi.mocked(committedEnvironment).mockReturnValue("vps");
  externalGatewayAcmeIssuersErrors({ ...managed, name: "vps-copy" }, flags);
  expect(vi.mocked(committedEnvironment)).toHaveBeenCalledWith({
    ...managed,
    name: "vps-copy",
  });
  expect(vi.mocked(appliedFlags)).toHaveBeenCalledWith(flags, "vps");
});

test("with acme-issuers on, the check passes where external-gateway is on", () => {
  flagsOn("external-gateway", "acme-issuers");
  acmeIssuersAppliesOnlyToVps();
  expect(externalGatewayAcmeIssuersErrors(managed, flags)).toEqual([]);
});

test("with external-gateway off, the check passes whatever acme-issuers is", () => {
  flagsOn("acme-issuers");
  acmeIssuersAppliesOnlyToVps();
  expect(externalGatewayAcmeIssuersErrors(managed, flags)).toEqual([]);
});

test("where acme-issuers does not apply, as in local and managed-example, the check stays silent with external-gateway on", () => {
  flagsOn("external-gateway");
  acmeIssuersAppliesOnlyToVps();
  for (const name of ["local", "managed-example"]) {
    expect(
      externalGatewayAcmeIssuersErrors({ ...managed, name }, flags),
      name,
    ).toEqual([]);
  }
});
