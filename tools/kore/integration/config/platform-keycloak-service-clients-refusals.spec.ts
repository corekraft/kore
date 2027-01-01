import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { componentValues, featureHelmArgs, loadRepository, platformHelmArgs } from "../../src/config/index.js";

const run = promisify(execFile);
const agentFlag = "agent-runtime-service-client";
const providerFlag = "credential-provider-service-client";

type Values = Record<string, string | boolean>;

async function render(name: string, overrides: Record<string, boolean> = {}, values: Values = {}): Promise<string> {
  const base = await loadRepository(name);
  const repository = { ...base, environment: { ...base.environment, features: { ...base.environment.features, ...overrides } } };
  const component = repository.catalog.components.find((candidate) => candidate.name === "kore-platform-keycloak")!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => ["--values", join(repository.root, file)]);
  const sets = Object.entries(values).flatMap(([key, value]) => (typeof value === "boolean" ? ["--set", `${key}=${value}`] : ["--set-string", `${key}=${value}`]));
  const { stdout } = await run("helm", ["template", component.name, join(repository.root, "infra/charts/platform-keycloak"), "--namespace", component.namespace, ...valuesArgs, ...featureHelmArgs(repository.environment), ...platformHelmArgs(repository.environment, component.name), ...sets]);
  return stdout;
}

test("with the agent runtime flag on an empty client id fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.clientId": "" }),
    /The agent-runtime service client has no SPIFFE client id\. Set agentRuntimeServiceClient\.clientId /,
  );
});

test("with the agent runtime flag on a client id that is not a SPIFFE identity fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.clientId": "not-a-spiffe-id" }),
    /The agent-runtime service client has no SPIFFE client id\. Set agentRuntimeServiceClient\.clientId /,
  );
});

test("with the agent runtime flag on an empty suborg fails the render naming the suborg setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.suborg": "" }),
    /The agent-runtime service client has no suborg\. Set agentRuntimeServiceClient\.suborg /,
  );
});

test("with the credential provider flag on an empty client id fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [providerFlag]: true }, { "credentialProviderServiceClient.clientId": "" }),
    /The credential-provider service client has no SPIFFE client id\. Set credentialProviderServiceClient\.clientId /,
  );
});

test("with the credential provider flag on a client id that is not a SPIFFE identity fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [providerFlag]: true }, { "credentialProviderServiceClient.clientId": "not-a-spiffe-id" }),
    /The credential-provider service client has no SPIFFE client id\. Set credentialProviderServiceClient\.clientId /,
  );
});
