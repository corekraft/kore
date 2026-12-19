import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../../src/config/index.js";
import { helmTemplateArgs } from "../../../src/platform/index.js";
import { withAbsoluteChart } from "../../../src/testing/index.js";

const request =
  "[Capability request: the waypoint of a suborg checks the issuer, the audience and the scope of a token behind service-token-checks](https://github.com/corekraft/kore/issues/6928)";

const issuer = "https://id.example.com/realms/platform";
const jwksUri = `${issuer}/protocol/openid-connect/certs`;

function render(repository: Repository, extra: string[]): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    [
      ...withAbsoluteChart(
        repository,
        component,
        helmTemplateArgs(repository, component),
      ),
      ...extra,
    ],
    {
      cwd: repository.root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
}

function tokenCheckArgs(enabled: boolean): string[] {
  return [
    "--set",
    `features.service-token-checks=${enabled}`,
    "--set",
    `meshTokenCheck.issuer=${issuer}`,
    "--set",
    `meshTokenCheck.jwksUri=${jwksUri}`,
    "--set",
    "meshTokenCheck.components[0].namespace=leads--vps",
    "--set",
    "meshTokenCheck.components[0].service=leads",
    "--set",
    "meshTokenCheck.components[0].audience=leads",
    "--set",
    "meshTokenCheck.components[0].scopes[0]=leads:read",
  ];
}

function documents(output: string, kind: string): string[] {
  return output
    .split(/^---$/m)
    .filter((document) => new RegExp(`^kind: ${kind}$`, "m").test(document));
}

test.skip(`request 6928: ${request} renders the token check with the issuer, the audience and the scope when the flag is on, and no token check when it is off, once its request lands`, async () => {
  const repository = await loadRepository("vps");

  const on = render(repository, tokenCheckArgs(true));
  const requestAuthentications = documents(on, "RequestAuthentication");
  const authorizationPolicies = documents(on, "AuthorizationPolicy");
  assert.equal(
    requestAuthentications.length,
    1,
    "the waypoint renders no RequestAuthentication for leads--vps: the token check does not exist yet",
  );
  assert.equal(
    authorizationPolicies.filter((document) =>
      document.includes("namespace: leads--vps"),
    ).length,
    1,
    "the waypoint renders no AuthorizationPolicy in leads--vps: the scope check does not exist yet",
  );
  assert.match(requestAuthentications[0]!, /namespace: leads--vps/);
  assert.ok(
    requestAuthentications[0]!.includes(`issuer: ${issuer}`),
    `the RequestAuthentication must name the issuer ${issuer}`,
  );
  assert.match(requestAuthentications[0]!, /audiences:\s+(- )?leads/);
  assert.match(authorizationPolicies[0]!, /namespace: leads--vps/);
  assert.match(authorizationPolicies[0]!, /leads:read/);

  const off = render(repository, tokenCheckArgs(false));
  assert.equal(
    documents(off, "RequestAuthentication").length,
    0,
    "with features.service-token-checks=false the waypoint must render no RequestAuthentication",
  );
  assert.equal(
    documents(off, "AuthorizationPolicy").filter((document) =>
      document.includes("leads:read"),
    ).length,
    0,
    "with features.service-token-checks=false no AuthorizationPolicy may name leads:read",
  );
});
