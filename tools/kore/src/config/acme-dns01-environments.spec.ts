import { beforeEach, expect, test, vi } from "vitest";
import {
  acmeDns01Errors,
  acmeDns01HelmArgs,
  acmeDns01Values,
  cloudflareZone,
} from "./acme-dns01.js";
import {
  externalGatewayStaticListenerFlag,
  featureEnabled,
} from "./features.js";
import { runTimeDomain } from "./run-time-domain.js";
import type { Environment } from "./types.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  acmeDns01Flag: "acme-dns01",
  externalGatewayStaticListenerFlag: "external-gateway-static-listener",
}));
vi.mock("./run-time-domain.js", () => ({
  runTimeDomain: vi.fn(),
  overlayDeclaresRealDomain: vi.fn(),
  platformDomainVariable: "KORE_PLATFORM_DOMAIN",
}));

const exampleDomain = "example.com";
const nonprodDomain = "nonprod.example.com";

const managed = {
  provider: "managed",
  registry: { address: "10.43.0.50:5000" },
  platform: { domain: "kore.internal", organizationId: "platform" },
  secrets: { storeName: "platform-secrets", sourceNamespace: "external" },
  telemetry: { otlpEndpoint: "http://otel-collector.observability.svc:4318" },
  features: { "acme-dns01": true },
} as const;

const nonprod: Environment = {
  ...managed,
  name: "nonprod",
  kubeContext: "kore-nonprod",
};
const prod: Environment = {
  ...managed,
  name: "prod",
  kubeContext: "kore-prod",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag !== externalGatewayStaticListenerFlag,
  );
  vi.mocked(runTimeDomain).mockImplementation((environment, env) =>
    environment.provider === "managed"
      ? env.KORE_PLATFORM_DOMAIN || undefined
      : undefined,
  );
});

test("a two-label platform domain is its own Cloudflare zone", () => {
  expect(cloudflareZone(exampleDomain)).toBe(exampleDomain);
});

test("a platform domain of more than two labels is solved in the zone two labels up, so a nonprod subdomain names the registrable zone", () => {
  expect(cloudflareZone(nonprodDomain)).toBe(exampleDomain);
  expect(cloudflareZone("a.b.example.com")).toBe(exampleDomain);
});

test("the nonprod platform certificate takes the run-time domain as its zone and its Cloudflare zone above it", () => {
  expect(
    acmeDns01Values(
      nonprod,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: nonprodDomain },
      [],
      [],
    ),
  ).toEqual({
    zone: nonprodDomain,
    solverZone: exampleDomain,
    suborgs: ["platform"],
  });
});

test("the prod platform certificate takes a two-label run-time domain as both its zone and its Cloudflare zone", () => {
  expect(
    acmeDns01Values(
      prod,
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

test("the nonprod platform certificate's Helm arguments carry the Cloudflare zone beside the platform domain, so the solver selects the registrable zone", () => {
  expect(
    acmeDns01HelmArgs(nonprod, "kore-local-tls", {
      KORE_PLATFORM_DOMAIN: nonprodDomain,
    }),
  ).toEqual([
    "--set-string",
    `acmeDns01.zone=${nonprodDomain}`,
    "--set-string",
    `acmeDns01.solverZone=${exampleDomain}`,
    "--set-json",
    `acmeDns01.suborgs=["platform"]`,
  ]);
});

test("nonprod with the placeholder in force refuses naming the nonprod environment and the variable, and builds no zone argument", () => {
  expect(acmeDns01Errors(nonprod, {})).toEqual([
    "environment nonprod turns on acme-dns01, which needs the platform domain: the overlay holds the placeholder kore.internal; set KORE_PLATFORM_DOMAIN in the shell that runs kore to the platform domain, or turn acme-dns01 off",
  ]);
  expect(() => acmeDns01HelmArgs(nonprod, "kore-local-tls", {})).toThrow(
    /KORE_PLATFORM_DOMAIN/,
  );
});

const vps: Environment = {
  ...managed,
  name: "vps",
  kubeContext: "kore-vps",
};
const threeLabelDomain = "kore.example.com";

test("the vps platform certificate keeps a two-label platform domain as its solver zone, as it did before the solver zone was derived", () => {
  expect(
    acmeDns01Values(
      vps,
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

test("a platform domain of three labels takes its last two labels as its solver zone in every environment, vps included", () => {
  for (const environment of [vps, nonprod, prod]) {
    expect(
      acmeDns01Values(
        environment,
        "kore-local-tls",
        { KORE_PLATFORM_DOMAIN: threeLabelDomain },
        [],
        [],
      )?.solverZone,
    ).toBe(exampleDomain);
  }
});

test("a platform domain of one label is refused, naming the domain, the two-label rule and the variable to set", () => {
  expect(() =>
    acmeDns01Values(
      nonprod,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: "localhost" },
      [],
      [],
    ),
  ).toThrow(/localhost.*at least two labels.*KORE_PLATFORM_DOMAIN/);
  expect(() =>
    acmeDns01Values(
      vps,
      "kore-local-tls",
      { KORE_PLATFORM_DOMAIN: "localhost" },
      [],
      [],
    ),
  ).toThrow(/localhost.*at least two labels.*KORE_PLATFORM_DOMAIN/);
});

test("with acme-dns01 off, nonprod and prod take no zone, no Cloudflare zone and no error, even with the placeholder in force", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  for (const environment of [nonprod, prod]) {
    expect(acmeDns01Errors(environment, {})).toEqual([]);
    expect(acmeDns01HelmArgs(environment, "kore-local-tls", {})).toEqual([]);
    expect(acmeDns01Values(environment, "kore-local-tls", {})).toBeUndefined();
  }
});
