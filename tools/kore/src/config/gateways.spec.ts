import { expect, test, vi } from "vitest";
import { fakeEnvironment, malformed } from "./config-support.js";
import {
  externalGatewayFlag,
  featureEnabled,
  serviceListenerSetsFlag,
} from "./features.js";
import {
  externalGateway,
  gatewayArgs,
  gatewayErrors,
  internalDomain,
  internalGateway,
  serviceListenerSetsOn,
} from "./gateways.js";
import type { Environment } from "./types.js";

vi.mock("./features.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./features.js")>();
  return { ...actual, featureEnabled: vi.fn(actual.featureEnabled) };
});

const platform = { domain: "example.com", organizationId: "platform" };
const legacy = { namespace: "kore-system", name: "kore-gateway", port: 443 };
const internal = { ...legacy, issuer: "kore-local-ca" };
const external = {
  namespace: "kore-system",
  name: "kore-gateway-external",
  port: 443,
  issuer: "acme-production",
};

function staging(fields: Record<string, unknown>): Environment {
  return fakeEnvironment(
    malformed<Partial<Environment>>({
      name: "staging",
      platform,
      ...fields,
    }),
  );
}

const neither =
  "environment staging must declare gateways.internal (or the single gateway field), for example kore-gateway in kore-system";

test("the sandbox claim rule is on exactly while service-listener-sets is on", () => {
  const environment = { features: { [serviceListenerSetsFlag]: true } };
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(serviceListenerSetsOn(environment)).toBe(true);
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    serviceListenerSetsFlag,
  );
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(serviceListenerSetsOn(environment)).toBe(false);
});

test("the internal Gateway is the declared gateways.internal entry", () => {
  expect(internalGateway(staging({ gateways: { internal } }))).toEqual(
    internal,
  );
});

test("an environment that declares only the single gateway field keeps it as the internal Gateway", () => {
  expect(internalGateway(staging({ gateway: legacy }))).toEqual(legacy);
});

test("an environment with no Gateway is refused, naming the fields and an example", () => {
  expect(() => internalGateway(staging({}))).toThrow(neither);
});

test("the external Gateway is absent unless gateways.external is declared", () => {
  expect(externalGateway(staging({ gateways: { internal } }))).toBeUndefined();
  expect(
    externalGateway(staging({ gateways: { internal, external } })),
  ).toEqual(external);
});

test("the internal domain is the platform domain when none is declared", () => {
  expect(internalDomain(staging({}))).toBe("example.com");
});

test("a declared internal domain is the internal domain", () => {
  expect(
    internalDomain(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
      }),
    ),
  ).toBe("internal.example.com");
});

test("a legacy-only or internal-only environment has no validation errors", () => {
  expect(gatewayErrors(staging({ gateway: legacy }))).toEqual([]);
  expect(gatewayErrors(staging({ gateways: { internal } }))).toEqual([]);
});

test("an external Gateway under the internal domain has no validation errors", () => {
  expect(
    gatewayErrors(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
        gateways: { internal, external },
      }),
    ),
  ).toEqual([]);
});

const issuerNeeded =
  "service-listener-sets is on in environment staging, which needs an issuer on gateways.internal: each suborg's wildcard certificate comes from it; add gateways.internal with name, namespace, port and issuer, for example kore-gateway in kore-system on port 443 with issuer kore-local-ca, or turn service-listener-sets off";

test("service-listener-sets on with no issuer on gateways.internal is refused before any mutation, naming the entry to add", () => {
  const listenerSets = { features: { [serviceListenerSetsFlag]: true } };
  expect(
    gatewayErrors(staging({ ...listenerSets, gateways: { internal: legacy } })),
  ).toEqual([issuerNeeded]);
  expect(gatewayErrors(staging({ ...listenerSets, gateway: legacy }))).toEqual([
    issuerNeeded,
  ]);
});

test("service-listener-sets on with an issuer on gateways.internal has no validation errors", () => {
  expect(
    gatewayErrors(
      staging({
        features: { [serviceListenerSetsFlag]: true },
        gateways: { internal },
      }),
    ),
  ).toEqual([]);
});

test("external-gateway and service-listener-sets on together are refused by the gateway checks, naming both flags, the overlay and the issue that removes the refusal", () => {
  expect(
    gatewayErrors(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
        features: {
          [externalGatewayFlag]: true,
          [serviceListenerSetsFlag]: true,
        },
        gateways: { internal, external },
      }),
    ),
  ).toEqual([
    "environment staging turns on external-gateway and service-listener-sets together, which lets port 80 admit any HTTPRoute from a labelled namespace until the admission policy enforces; turn one of the two flags off in the staging overlay. Admission policy: limit port 80 of the external gateway to the redirect and solver routes (https://github.com/corekraft/kore/issues/4662) removes this refusal when it enforces",
  ]);
});

test("service-listener-sets off needs no issuer, so the single gateway field alone is valid", () => {
  expect(
    gatewayErrors(
      staging({
        features: { [serviceListenerSetsFlag]: false },
        gateway: legacy,
      }),
    ),
  ).toEqual([]);
});

test("an external Gateway with no internal domain is refused, naming the field and the fix", () => {
  expect(gatewayErrors(staging({ gateways: { internal, external } }))).toEqual([
    "platform.internalDomain is required when gateways.external is declared: set it to internal.example.com in environment staging",
  ]);
});

test("an internal domain that is not internal. under the platform domain is refused with the value read", () => {
  for (const internalDomainValue of ["example.com", "internal.example.net"]) {
    expect(
      gatewayErrors(
        staging({
          platform: { ...platform, internalDomain: internalDomainValue },
          gateways: { internal, external },
        }),
      ),
    ).toEqual([
      `platform.internalDomain must be internal.example.com when gateways.external is declared, in environment staging, got "${internalDomainValue}"`,
    ]);
  }
});

test("an external Gateway with no internal Gateway is refused, naming the entry to add", () => {
  expect(
    gatewayErrors(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
        gateways: { external },
      }),
    ),
  ).toEqual([
    "gateways.internal is required when gateways is declared; add gateways.internal with name, namespace, port and issuer (for example kore-gateway in kore-system on port 443 with issuer kore-local-ca) in environment staging",
  ]);
});

test("a declared internal domain with no external Gateway must equal the platform domain", () => {
  expect(
    gatewayErrors(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
        gateways: { internal },
      }),
    ),
  ).toEqual([
    'platform.internalDomain must equal platform.domain (example.com) when gateways.external is not declared, in environment staging, got "internal.example.com"; remove platform.internalDomain to use the platform domain',
  ]);
});

test("the single gateway field and gateways.internal must name the same Gateway", () => {
  expect(
    gatewayErrors(
      staging({
        gateway: { ...legacy, port: 8443 },
        gateways: { internal },
      }),
    ),
  ).toEqual([
    "gateway and gateways.internal name different Gateways in environment staging: make gateways.internal match gateway (name, namespace and port), or remove gateway",
  ]);
});

test("an environment with neither the single gateway field nor gateways.internal is refused", () => {
  expect(gatewayErrors(staging({}))).toEqual([neither]);
});

test("an entry with a bad port, namespace, name or issuer is refused, naming the field", () => {
  expect(
    gatewayErrors(
      staging({
        gateways: {
          internal: {
            namespace: "Kore_System",
            name: "kore-gateway",
            port: 0,
            issuer: "kore-local-ca",
          },
        },
      }),
    ),
  ).toEqual([
    'gateways.internal.namespace must be a lowercase DNS label, for example kore-system, in environment staging, got "Kore_System"',
    "gateways.internal.port must be a whole number from 1 to 65535, for example 443, in environment staging, got 0",
  ]);
  expect(
    gatewayErrors(
      staging({
        gateways: {
          internal: { ...legacy, name: "Kore Gateway", issuer: undefined },
        },
      }),
    ),
  ).toEqual([
    'gateways.internal.name must be a lowercase DNS label, for example kore-gateway, in environment staging, got "Kore Gateway"',
    "gateways.internal.issuer must be a lowercase DNS label naming the certificate issuer, for example kore-local-ca, in environment staging, got undefined",
  ]);
});

test("an external Gateway with the internal Gateway's name is refused", () => {
  expect(
    gatewayErrors(
      staging({
        platform: { ...platform, internalDomain: "internal.example.com" },
        gateways: { internal, external: { ...external, name: "kore-gateway" } },
      }),
    ),
  ).toEqual([
    "gateways.external.name must differ from gateways.internal.name (kore-gateway) in environment staging",
  ]);
});

function internalGatewayValues(args: string[]): string[] {
  return args.filter((arg) => arg.startsWith("internalGateway."));
}

test("with service-listener-sets on, the platform-apis chart is handed the internal Gateway and its issuer, as set and set-string pairs", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = staging({ gateways: { internal } });
  expect(gatewayArgs(environment, "kore-platform-apis")).toEqual([
    "--set-string",
    "internalGateway.name=kore-gateway",
    "--set-string",
    "internalGateway.namespace=kore-system",
    "--set",
    "internalGateway.port=443",
    "--set-string",
    "internalGateway.issuer=kore-local-ca",
  ]);
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    serviceListenerSetsFlag,
  );
});

test("with service-listener-sets off the platform-apis chart is handed no internal Gateway argument", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    gatewayArgs(staging({ gateways: { internal } }), "kore-platform-apis"),
  ).toEqual([]);
});

test("with service-listener-sets on, an environment that names its Gateway only in the single field passes no issuer, so the chart refuses to render without one", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    internalGatewayValues(
      gatewayArgs(staging({ gateway: legacy }), "kore-platform-apis"),
    ),
  ).toEqual([
    "internalGateway.name=kore-gateway",
    "internalGateway.namespace=kore-system",
    "internalGateway.port=443",
  ]);
});

test("the internal Gateway arguments go to the platform-apis chart only, never to another component", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  expect(
    gatewayArgs(staging({ gateways: { internal } }), "kore-platform-backstage"),
  ).toEqual([]);
});
