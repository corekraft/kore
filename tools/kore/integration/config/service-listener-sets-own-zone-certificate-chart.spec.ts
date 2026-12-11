import { expect, test } from "vitest";
import {
  workload,
  flagOn,
  flagOff,
  gateways,
  externalDefault,
  namesArgs,
  render,
  withoutSourceHeaders,
  ofKind,
} from "./service-listener-sets-support.js";

const zone = ["--set", "externalCertificates.ownZone=acme.example.com"];
const issuer = [
  "--set",
  "externalCertificates.ownZoneIssuer=letsencrypt-staging",
];

const external = (...names: string[]) =>
  namesArgs({ ...externalDefault, public: names });

async function certificates(...set: string[]): Promise<string[]> {
  const rendered = await render(...workload, ...gateways, ...flagOn, ...set);
  return ofKind(rendered, "Certificate").map(withoutSourceHeaders);
}

test("the default public name gets one DNS-01 Certificate with the Secret name that its ListenerSet reads", async () => {
  expect(
    await certificates(
      ...external("auth.acme.example.com"),
      ...zone,
      ...issuer,
    ),
  ).toEqual([
    `apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: auth-external-8468656c
  labels:
    app.kubernetes.io/part-of: auth
spec:
  secretName: auth-external-8468656c-tls
  dnsNames:
    - "auth.acme.example.com"
  issuerRef:
    kind: ClusterIssuer
    name: letsencrypt-staging`,
  ]);
});

test("an own-zone name gets a Certificate, and a claimed name, an apex, a wildcard and a foreign name get none", async () => {
  const found = await certificates(
    ...external(
      "www.acme.example.com",
      "login.example.com",
      "example.com",
      "acme.example.com",
      "*.acme.example.com",
      "shop.example.net",
    ),
    ...zone,
    ...issuer,
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toContain(`    - "www.acme.example.com"\n`);
});

test("an internal service gets no Certificate", async () => {
  const internal = namesArgs({ ...externalDefault, gateway: "internal" });
  expect(await certificates(...internal, ...zone, ...issuer)).toEqual([]);
});

test("with no zone or no issuer no Certificate renders", async () => {
  const names = external("auth.acme.example.com");
  expect(await certificates(...names, ...zone)).toEqual([]);
  expect(await certificates(...names, ...issuer)).toEqual([]);
});

test("a name that also takes HTTP-01 gets only the HTTP-01 Certificate", async () => {
  const found = await certificates(
    ...external("www.acme.example.com"),
    ...zone,
    ...issuer,
    "--set-json",
    'externalCertificates.names=["www.acme.example.com"]',
    "--set",
    "externalCertificates.issuer=letsencrypt-staging",
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toContain(`platform.kore.dev/acme-challenge: "http01"`);
});

test("with the flag off the zone and the issuer change nothing, even for an external service", async () => {
  const names = external("auth.acme.example.com");
  const without = await render(...workload, ...gateways, ...flagOff, ...names);
  const withZone = await render(
    ...workload,
    ...gateways,
    ...flagOff,
    ...names,
    ...zone,
    ...issuer,
  );
  expect(withoutSourceHeaders(withZone)).toBe(withoutSourceHeaders(without));
});
