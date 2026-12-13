import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { render } from "./gateway-service-support.js";

const staticListenerFlags = {
  "platform-shared-gateway": true,
  "service-listener-sets": false,
  "external-gateway": true,
  "external-gateway-suborg-routes": false,
  "external-gateway-static-listener": true,
};

function withFeatures(
  repository: Repository,
  features: Record<string, boolean>,
): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
    },
  };
}

function documentNamed(
  output: string,
  kind: string,
  name: string,
): string | undefined {
  return output
    .split(/^---$/m)
    .find(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
}

test("with external-gateway-static-listener off the external Gateway has only its HTTP listener, and no external wildcard Certificate renders", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      ...staticListenerFlags,
      "external-gateway-static-listener": false,
    }),
  );
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.doesNotMatch(gateway, /name: https-platform/);
  assert.doesNotMatch(output, /kore-platform-external-wildcard/);
});

test("with external-gateway-static-listener on the external Gateway has an HTTPS listener on 443 for the platform wildcard, terminated with the external wildcard Secret and admitting HTTPRoute only from shared-Gateway namespaces", async () => {
  const base = await loadRepository("vps");
  const { domain } = base.environment.platform;
  const output = render(withFeatures(base, staticListenerFlags));
  const gateway = documentNamed(output, "Gateway", "kore-gateway-external");
  assert.ok(gateway, "the external Gateway renders");
  assert.match(
    gateway,
    new RegExp(
      `- name: https-platform\\s+hostname: "\\*\\.platform\\.${domain.replaceAll(".", "\\.")}"\\s+port: 443\\s+protocol: HTTPS\\s+tls:\\s+mode: Terminate\\s+certificateRefs:\\s+- \\{kind: Secret, name: kore-platform-external-wildcard-tls\\}\\s+allowedRoutes:\\s+kinds: \\[\\{kind: HTTPRoute\\}\\]\\s+namespaces: \\{from: Selector, selector: \\{matchLabels: \\{platform\\.kore\\.dev/shared-gateway: "true"\\}\\}\\}`,
    ),
  );
  assert.match(gateway, /- name: http\n/, "the HTTP listener is still there");
});

test("with external-gateway-static-listener on a wildcard Certificate for the platform domain is issued by the external issuer into kore-system", async () => {
  const base = await loadRepository("vps");
  const { domain } = base.environment.platform;
  const output = render(withFeatures(base, staticListenerFlags));
  const certificate = documentNamed(
    output,
    "Certificate",
    "kore-platform-external-wildcard",
  );
  assert.ok(certificate, "the external wildcard Certificate renders");
  assert.equal(certificate.match(/^  namespace: (.+)$/m)?.[1], "kore-system");
  assert.equal(
    certificate.match(/secretName: (.+)$/m)?.[1],
    "kore-platform-external-wildcard-tls",
  );
  assert.match(
    certificate,
    new RegExp(
      `dnsNames:\\s+- "\\*\\.platform\\.${domain.replaceAll(".", "\\.")}"\\s+issuerRef:\\s+kind: ClusterIssuer\\s+name: letsencrypt-staging`,
    ),
  );
});

test("with external-gateway-static-listener on and no platformDnsNames value, the external wildcard Certificate keeps its one dnsName, the platform wildcard", async () => {
  const base = await loadRepository("vps");
  const { domain } = base.environment.platform;
  const output = render(withFeatures(base, staticListenerFlags));
  const certificate = documentNamed(
    output,
    "Certificate",
    "kore-platform-external-wildcard",
  );
  assert.ok(certificate, "the external wildcard Certificate renders");
  assert.match(
    certificate,
    new RegExp(
      `dnsNames:\\n    - "\\*\\.platform\\.${domain.replaceAll(".", "\\.")}"\\n  issuerRef:`,
    ),
  );
});

test("with external-gateway-static-listener on and platformDnsNames set to two host names, the external wildcard Certificate names exactly those two hosts and no wildcard", async () => {
  const base = await loadRepository("vps");
  const { domain } = base.environment.platform;
  const consoleHost = `console.platform.${domain}`;
  const statusHost = `status.platform.${domain}`;
  const output = render(withFeatures(base, staticListenerFlags), [
    "--set-json",
    `externalGateway.platformDnsNames=${JSON.stringify([consoleHost, statusHost])}`,
  ]);
  const certificate = documentNamed(
    output,
    "Certificate",
    "kore-platform-external-wildcard",
  );
  assert.ok(certificate, "the external wildcard Certificate renders");
  assert.match(
    certificate,
    new RegExp(
      `dnsNames:\\n    - "${consoleHost.replaceAll(".", "\\.")}"\\n    - "${statusHost.replaceAll(".", "\\.")}"\\n  issuerRef:`,
    ),
  );
  assert.doesNotMatch(certificate, /\*\./);
});

test("with external-gateway off the static listener and its Certificate render nothing, even when the flag is on", async () => {
  const base = await loadRepository("vps");
  const output = render(
    withFeatures(base, {
      ...staticListenerFlags,
      "external-gateway": false,
    }),
  );
  assert.equal(
    documentNamed(output, "Gateway", "kore-gateway-external"),
    undefined,
  );
  assert.doesNotMatch(output, /kore-platform-external-wildcard/);
});
