import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { loadRepository, type Repository } from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const mcpEndpointFlags = {
  "ingress-agentgateway": true,
  "platform-shared-gateway": true,
  "service-listener-sets": true,
  "external-gateway": true,
  "mcp-endpoints": true,
};

const mcpEndpointArgs = [
  "--set",
  "mcpEndpoints[0].name=orders",
  "--set",
  "mcpEndpoints[0].host=orders.orders.svc",
  "--set",
  "mcpEndpoints[0].port=8080",
  "--set",
  "mcpEndpoints[0].path=/mcp",
  "--set",
  "mcpEndpoints[0].reach=internal",
  "--set",
  "mcpEndpoints[0].tools[0].name=createOrder",
  "--set",
  "mcpEndpoints[0].tools[0].scope=orders:write",
  "--set",
  "mcpEndpoints[1].name=quotes",
  "--set",
  "mcpEndpoints[1].host=quotes.quotes.svc",
  "--set",
  "mcpEndpoints[1].port=8080",
  "--set",
  "mcpEndpoints[1].path=/mcp",
  "--set",
  "mcpEndpoints[1].reach=public",
  "--set",
  "mcpEndpoints[1].tools[0].name=listQuotes",
  "--set",
  "mcpEndpoints[1].tools[0].scope=quotes:read",
];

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

function parentGatewayNames(document: string): string[] {
  return [
    ...document.matchAll(/^\s*-?\s*name: (kore-gateway(?:-external)?)$/gm),
  ].map((match) => match[1]!);
}

test.skip("Capability request: a component that speaks MCP gets an MCP endpoint at the Gateway behind mcp-endpoints once its request lands", async () => {
  const repository = await loadRepository("vps");
  const output = render(
    withFeatures(repository, mcpEndpointFlags),
    mcpEndpointArgs,
  );
  const documents = output.split(/^---$/m);

  const backends = documents.filter(
    (document) =>
      /^kind: AgentgatewayBackend$/m.test(document) &&
      /^ +mcp:$/m.test(document),
  );
  expect(backends).toHaveLength(2);

  const routes = documents.filter((document) =>
    /^kind: HTTPRoute$/m.test(document),
  );
  const ordersRoute = routes.find((document) =>
    document.includes("/mcp/orders"),
  );
  const quotesRoute = routes.find((document) =>
    document.includes("/mcp/quotes"),
  );
  expect(ordersRoute).toBeDefined();
  expect(quotesRoute).toBeDefined();
  expect(parentGatewayNames(ordersRoute!)).toEqual(["kore-gateway"]);
  expect(new Set(parentGatewayNames(quotesRoute!))).toEqual(
    new Set(["kore-gateway", "kore-gateway-external"]),
  );

  const policies = agentgatewayPolicies(output);
  expect(policies).toHaveLength(2);
  const ordersPolicy = policies.find((document) =>
    document.includes("orders:write"),
  );
  const quotesPolicy = policies.find((document) =>
    document.includes("quotes:read"),
  );
  expect(ordersPolicy).toContain("jwtAuthentication");
  expect(quotesPolicy).toContain("jwtAuthentication");

  const off = render(
    withFeatures(repository, {
      ...mcpEndpointFlags,
      "mcp-endpoints": false,
    }),
    mcpEndpointArgs,
  );
  expect(off).not.toContain("/mcp/orders");
  expect(off).not.toContain("/mcp/quotes");
  expect(
    off
      .split(/^---$/m)
      .filter((document) => /^ +mcp:$/m.test(document)),
  ).toEqual([]);
  expect(
    agentgatewayPolicies(off).filter(
      (document) =>
        document.includes("orders:write") || document.includes("quotes:read"),
    ),
  ).toEqual([]);
});
