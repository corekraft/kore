import { expect, test, vi, beforeEach } from "vitest";
import {
  foreignCertificateFailure,
  foreignCertificateMessage,
  foreignCertificateResources,
} from "./foreign-certificate.js";
import {
  externalGatewaySuborgRoutesFlag,
  featureEnabled,
  serviceListenerSetsFlag,
  type Component,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";

vi.mock("../config/index.js", () => ({
  externalGatewaySuborgRoutesFlag: "external-gateway-suborg-routes",
  featureEnabled: vi.fn(),
  serviceListenerSetsFlag: "service-listener-sets",
  foreignCertificateName: (host: string): string =>
    `foreign-${host.replaceAll(".", "-")}`,
}));

const environment: Pick<Environment, "features"> = { features: {} };

const repository = (
  foreignNames: string[],
): Pick<Repository, "foreignNames"> & {
  environment: Pick<Environment, "features">;
} => ({ foreignNames, environment });

const component = (name: string): Pick<Component, "name"> => ({ name });

const base = ["--context", "kore-vps", "--namespace", "kore-system"];

const turnedOn = (...flags: string[]): void => {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    flags.includes(flag),
  );
};

beforeEach(() => {
  vi.resetAllMocks();
  turnedOn();
});

test("with both flags off, each foreign name waits on its own Certificate, and only the platform certificate component waits on them", () => {
  const names = ["pay.example.net", "shop.example.org"];
  expect(
    foreignCertificateResources(repository(names), component("kore-local-tls")),
  ).toEqual([
    "certificate/foreign-pay-example-net",
    "certificate/foreign-shop-example-org",
  ]);
  expect(
    foreignCertificateResources(repository(names), component("cert-manager")),
  ).toEqual([]);
});

test("with only service-listener-sets on, each foreign name waits on its own Certificate, as with both flags off, since the external gateway does not yet admit the workload's solver", () => {
  turnedOn(serviceListenerSetsFlag);
  expect(
    foreignCertificateResources(
      repository(["pay.example.net", "shop.example.org"]),
      component("kore-local-tls"),
    ),
  ).toEqual([
    "certificate/foreign-pay-example-net",
    "certificate/foreign-shop-example-org",
  ]);
});

test("with service-listener-sets and external-gateway-suborg-routes on, the platform certificate waits on no foreign Certificate, since the workload chart renders each claimed name's", () => {
  turnedOn(serviceListenerSetsFlag, externalGatewaySuborgRoutesFlag);
  expect(
    foreignCertificateResources(
      repository(["pay.example.net"]),
      component("kore-local-tls"),
    ),
  ).toEqual([]);
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    externalGatewaySuborgRoutesFlag,
  );
});

test("with no foreign name, no foreign Certificate is waited on, so readiness is what it was", () => {
  expect(
    foreignCertificateResources(repository([]), component("kore-local-tls")),
  ).toEqual([]);
});

test("a name that does not resolve is named as the cause, with the A record that fixes it and the ACME error", () => {
  expect(
    foreignCertificateMessage(
      "pay.example.net",
      "Waiting for HTTP-01 challenge propagation: lookup pay.example.net: no such host",
    ),
  ).toBe(
    "foreign name pay.example.net is not proven: the public DNS of pay.example.net does not resolve to the platform. Fix: at the DNS provider of pay.example.net, create an A record for pay.example.net that points at the platform's external address (ADR 0160), then run kore platform up again. ACME said: Waiting for HTTP-01 challenge propagation: lookup pay.example.net: no such host",
  );
});

test("a name that resolves but cannot be reached on port 80 is named as the cause, with the port to open, never the A record", () => {
  expect(
    foreignCertificateMessage(
      "pay.example.net",
      "Waiting for HTTP-01 challenge propagation: dial tcp 203.0.113.9:80: connect: connection refused",
    ),
  ).toBe(
    "foreign name pay.example.net is not proven: port 80 of the platform's external address cannot be reached for pay.example.net. Fix: open port 80 on the platform's external Gateway, so the HTTP-01 challenge for pay.example.net can reach it, then run kore platform up again. ACME said: Waiting for HTTP-01 challenge propagation: dial tcp 203.0.113.9:80: connect: connection refused",
  );
});

test("a name that reaches the platform but whose challenge path answers with another status is named as the cause, with the Gateway and route to check", () => {
  expect(
    foreignCertificateMessage(
      "shop.example.org",
      "Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'",
    ),
  ).toBe(
    "foreign name shop.example.org is not proven: shop.example.org reaches the platform but the challenge path is not served. Fix: check the external Gateway's HTTP listener and the solver HTTPRoute for shop.example.org, then run kore platform up again. ACME said: Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'",
  );
});

test("a challenge reason no rule recognises still names the name and the reason, with the challenge to read, never a bare timeout", () => {
  expect(
    foreignCertificateMessage("shop.example.org", "something new went wrong"),
  ).toBe(
    "foreign name shop.example.org is not proven: the ACME challenge for shop.example.org did not pass. Fix: read the challenge for shop.example.org with kubectl describe challenges, then run kore platform up again. ACME said: something new went wrong",
  );
});

test("a foreign name with no challenge yet is named as not started, with the Certificate to read, not the A record", () => {
  expect(foreignCertificateMessage("shop.example.org", undefined)).toBe(
    "foreign name shop.example.org is not proven: no challenge exists yet, so its Certificate has not started. Fix: read the platform's Certificates with kubectl describe certificates, then run kore platform up again.",
  );
});

test("the failure reads the challenges in the namespace and names the one for the resource it is given", async () => {
  const run = vi.fn().mockResolvedValue({
    stdout:
      "pay.example.net\tWaiting for HTTP-01 challenge propagation: lookup pay.example.net: no such host\nshop.example.org\tWaiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'\n",
    stderr: "",
  });
  const runner: Runner = { run };
  const message = await foreignCertificateFailure(
    runner,
    base,
    "certificate/foreign-shop-example-org",
    ["pay.example.net", "shop.example.org"],
  );
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      ...base,
      "get",
      "challenges.acme.cert-manager.io",
      "--output",
      'jsonpath={range .items[*]}{.spec.dnsName}{"\\t"}{.status.reason}{"\\n"}{end}',
    ],
    { capture: true },
  );
  expect(message).toBe(
    foreignCertificateMessage(
      "shop.example.org",
      "Waiting for HTTP-01 challenge propagation: wrong status code '404', expected '200'",
    ),
  );
});

test("a Certificate that no service record claims a foreign name for is named as unclaimed, with the command that finds the record", async () => {
  const run = vi.fn().mockResolvedValue({ stdout: "", stderr: "" });
  const runner: Runner = { run };
  expect(
    await foreignCertificateFailure(
      runner,
      base,
      "certificate/foreign-x-example-org",
      ["shop.example.org"],
    ),
  ).toBe(
    "certificate/foreign-x-example-org is not proven: no service record claims a foreign name for it. Fix: run kore validate, then kore platform up again.",
  );
});
