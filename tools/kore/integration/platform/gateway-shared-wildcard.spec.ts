import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import {
  withAbsoluteChart,
  withGatewayFlagsOff,
} from "../../src/testing/index.js";
import { escapeRegExp, localPlatform } from "../local-platform-support.js";

function render(repository: Repository): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function withSharedGateway(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        "platform-shared-gateway": on,
      },
    },
  };
}

test("with platform-shared-gateway off the Gateway has its one HTTPS listener and no wildcard Certificate renders", async () => {
  const { domain } = await localPlatform();
  const output = render(
    withSharedGateway(
      withGatewayFlagsOff(await loadRepository("local")),
      false,
    ),
  );
  assert.doesNotMatch(output, new RegExp(escapeRegExp(`*.platform.${domain}`)));
  assert.doesNotMatch(output, /kore-platform-wildcard/);
  assert.doesNotMatch(output, /kind: Certificate/);
});

test("with platform-shared-gateway on the wildcard is a second HTTPS listener on the same port, beside the platform domain", async () => {
  const repository = withSharedGateway(
    withGatewayFlagsOff(await loadRepository("local")),
    true,
  );
  const { domain, gatewayPort } = await localPlatform();
  const output = render(repository);
  assert.match(
    output,
    new RegExp(
      `- name: https\\s+hostname: "${escapeRegExp(domain)}"\\s+port: ${gatewayPort}\\s+protocol: HTTPS`,
    ),
  );
  assert.match(
    output,
    new RegExp(
      `- name: https-platform\\s+hostname: "${escapeRegExp(`*.platform.${domain}`)}"\\s+port: ${gatewayPort}\\s+protocol: HTTPS\\s+tls:\\s+mode: Terminate\\s+certificateRefs:\\s+- \\{kind: Secret, name: kore-platform-wildcard-tls\\}`,
    ),
  );
});

test("with platform-shared-gateway on a Certificate for the wildcard is issued by the local CA into kore-system", async () => {
  const { domain } = await localPlatform();
  const output = render(
    withSharedGateway(withGatewayFlagsOff(await loadRepository("local")), true),
  );
  assert.match(
    output,
    new RegExp(
      `kind: Certificate\\s+metadata:\\s+name: kore-platform-wildcard\\s+namespace: kore-system[\\s\\S]*?secretName: kore-platform-wildcard-tls\\s+dnsNames:\\s+- "${escapeRegExp(`*.platform.${domain}`)}"\\s+issuerRef:\\s+kind: ClusterIssuer\\s+name: kore-local-ca`,
    ),
  );
});
