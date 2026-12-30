import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const environments = ["local", "nonprod"];
const lookupSelf = "auth/token/lookup-self";
const tokenPath = /^auth\/token(\/|$)/;

type Rule = { path: string; capabilities: string[] };

function unescapeHcl(text: string): string {
  return text.replace(/\\(["\\n])/g, (_, char: string) =>
    char === "n" ? "\n" : char,
  );
}

async function bootstrapPolicy(environment: string): Promise<string> {
  const values = `${repositoryRoot}infra/environments/${environment}/values/openbao-operator-login.yaml`;
  const text = await readFile(values, "utf8");
  const config = (
    JSON.parse(text) as { server: { ha: { raft: { config: string } } } }
  ).server.ha.raft.config;
  const written =
    /request "write-bootstrap-policy" \{[\s\S]*?policy = "((?:[^"\\]|\\.)*)"/.exec(
      config,
    );
  assert.ok(
    written,
    `${values} must hold the write-bootstrap-policy request with a policy`,
  );
  return unescapeHcl(written[1] ?? "");
}

function rulesOf(policy: string): Rule[] {
  return [
    ...policy.matchAll(/path "([^"]+)" \{\s*capabilities = \[([^\]]*)\]\s*\}/g),
  ].map((match) => ({
    path: match[1] ?? "",
    capabilities: [...(match[2] ?? "").matchAll(/"([^"]+)"/g)].map(
      (item) => item[1] ?? "",
    ),
  }));
}

for (const environment of environments) {
  test(`${environment}: the bootstrap policy grants read on auth/token/lookup-self and no other capability`, async () => {
    const rules = rulesOf(await bootstrapPolicy(environment));
    assert.deepEqual(
      rules.filter((rule) => rule.path === lookupSelf),
      [{ path: lookupSelf, capabilities: ["read"] }],
    );
  });

  test(`${environment}: the bootstrap policy gives no other path below auth/token/`, async () => {
    const policy = await bootstrapPolicy(environment);
    const rules = rulesOf(policy);
    assert.equal(
      rules.length,
      policy.match(/path "/g)?.length,
      "every path block of the bootstrap policy must be read by this spec",
    );
    assert.deepEqual(
      rules.map((rule) => rule.path).filter((path) => tokenPath.test(path)),
      [lookupSelf],
    );
  });
}
