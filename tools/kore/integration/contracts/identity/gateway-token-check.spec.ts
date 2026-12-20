import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const tokenCheckFlags = {
  "ingress-agentgateway": true,
  "platform-shared-gateway": true,
  "service-listener-sets": true,
  "external-gateway": true,
  "service-access-field": true,
  "service-token-checks": true,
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

function render(repository: Repository, extraArgs: string[] = []): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extraArgs,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function agentgatewayPolicies(output: string): string[] {
  return output
    .split(/^---$/m)
    .filter((document) => /^kind: AgentgatewayPolicy$/m.test(document));
}

function policyName(document: string): string | undefined {
  return /^ {2}name: (\S+)$/m.exec(document)?.[1];
}

function targetGateway(document: string): string | undefined {
  return /kind: Gateway\n\s+name: (\S+)/.exec(document)?.[1];
}

function renderGoldenPathWorkload(
  repository: Repository,
  extraArgs: string[],
): string {
  return execFileSync(
    "helm",
    [
      "template",
      "golden-path-workload",
      "infra/charts/golden-path-workload",
      "--set",
      "service=leads",
      "--set",
      "features.service-token-checks=true",
      "--set",
      "ingress.host=leads.example.com",
      "--set",
      "ingress.gatewayClassName=agentgateway",
      "--set",
      `frontend.image=ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`,
      ...extraArgs,
    ],
    { cwd: repository.root, encoding: "utf8" },
  );
}

test.skip("Capability request: both ingress Gateways check the issuer, the audience and the expiry of a token behind service-token-checks once its request lands", async () => {
  const repository = await loadRepository("vps");
  const output = render(withFeatures(repository, tokenCheckFlags));
  const documents = new Map(
    agentgatewayPolicies(output).map((document) => [
      policyName(document),
      document,
    ]),
  );
  expect(new Set(documents.keys())).toEqual(
    new Set(["kore-gateway-external-token-check", "kore-gateway-token-check"]),
  );

  const internal = documents.get("kore-gateway-token-check")!;
  expect(targetGateway(internal)).toBe("kore-gateway");
  const external = documents.get("kore-gateway-external-token-check")!;
  expect(targetGateway(external)).toBe("kore-gateway-external");

  for (const document of [internal, external]) {
    expect(document).toContain("jwtAuthentication");
    expect(document).toContain("/realms/platform");
  }

  const off = render(
    withFeatures(repository, {
      ...tokenCheckFlags,
      "service-token-checks": false,
    }),
  );
  const offNames = agentgatewayPolicies(off).map(policyName);
  expect(offNames.filter((name) => name?.endsWith("token-check"))).toEqual([]);
});

test.skip("Capability request: a route states the scopes that a token needs behind service-token-checks once its request lands", async () => {
  const repository = await loadRepository("vps");
  const withScopes = renderGoldenPathWorkload(repository, [
    "--set",
    "ingress.tokenCheck.audience=leads",
    "--set",
    "ingress.tokenCheck.scopes[0]=leads:read",
  ]);
  const policies = agentgatewayPolicies(withScopes);
  expect(policies).toHaveLength(1);
  expect(policies[0]).toContain("leads:read");

  const withoutTokenCheck = renderGoldenPathWorkload(repository, []);
  expect(agentgatewayPolicies(withoutTokenCheck)).toEqual([]);
});
