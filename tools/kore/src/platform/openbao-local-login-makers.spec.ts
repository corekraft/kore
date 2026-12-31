import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import type { Environment } from "../config/index.js";
import { loginNamesOf } from "../security/index.js";
import { vaultStack } from "./openbao-local-chain-actions.js";
import { bootstrapPolicyName } from "./openbao-local-chain-reads.js";
import {
  credentialStack,
  madeUpStack,
  madeUpValue,
  secretsApiStack,
  secretsApiSuborgs,
} from "./openbao-local-chain-stacks.js";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const localLoginPath =
  "infra/environments/local/values/openbao-operator-login.yaml";
const localEnvironment = {
  name: "local",
  componentValues: { openbao: [localLoginPath] },
} as unknown as Environment;

const approvedRoles = [
  "kore-credential-provider",
  "kore-openbao-snapshot",
  "kore-signin-test-job",
  "kore-signin-test-sweeper",
  "kore-suborgs",
  "made-up-payments",
  "secrets-api-acme",
  "secrets-api-globex",
];
const approvedPolicies = [...approvedRoles, bootstrapPolicyName];
const stacks = [vaultStack, credentialStack, secretsApiStack, madeUpStack];

async function literalNamesOf(directory: string): Promise<string[]> {
  const text = await readFile(join(repoRoot, directory, "main.tf"), "utf8");
  return [
    ...text.matchAll(
      /^\s*(?:name|role_name|policy_name)\s*=\s*"([a-z0-9-]+)"\s*$/gm,
    ),
  ].map((match) => match[1] ?? "");
}

async function stackNames(): Promise<Set<string>> {
  const literal = (
    await Promise.all(stacks.map((stack) => literalNamesOf(stack.directory)))
  ).flat();
  const derived = [
    ...secretsApiSuborgs.map((suborg) => `secrets-api-${suborg}`),
    madeUpValue,
  ];
  return new Set([...literal, ...derived]);
}

function namesOf(login: { roles: string[]; policies: string[] }): string[] {
  return [...new Set([...login.roles, ...login.policies])].sort();
}

describe("the local operator login names the approved roles and policies", () => {
  test("names the globex suborg as a role and as a policy", async () => {
    const login = await loginNamesOf(repoRoot, localEnvironment);

    expect(login.roles).toContain("secrets-api-globex");
    expect(login.policies).toContain("secrets-api-globex");
  });

  test("names the approved roles and the approved policies, and no other name", async () => {
    const login = await loginNamesOf(repoRoot, localEnvironment);

    expect(
      [...login.roles].sort(),
      `The local operator login names ${login.roles.length} roles, and the approved list has ${approvedRoles.length}. Add or remove roles in ${localLoginPath} so that the roles equal the approved list.`,
    ).toEqual([...approvedRoles].sort());
    expect(
      [...login.policies].sort(),
      `The local operator login names ${login.policies.length} policies, and the approved list has ${approvedPolicies.length}. Add or remove policies in ${localLoginPath} so that the policies equal the approved list.`,
    ).toEqual([...approvedPolicies].sort());
  });
});

describe("the names of the local operator login and the names the chain stacks make", () => {
  test("gives every name of the local operator login a maker in a chain stack, bootstrap excepted", async () => {
    const login = await loginNamesOf(repoRoot, localEnvironment);
    const makers = await stackNames();
    const withoutMaker = namesOf(login).filter(
      (name) => name !== bootstrapPolicyName && !makers.has(name),
    );

    expect(
      withoutMaker,
      `${withoutMaker.length} names of ${localLoginPath} have no maker in a chain stack: ${withoutMaker.join(", ")}. Remove each name from the file, or add the stack that makes it.`,
    ).toEqual([]);
  });

  test("gives every name that a chain stack makes a role and a policy in the local operator login", async () => {
    const login = await loginNamesOf(repoRoot, localEnvironment);
    const makers = [...(await stackNames())].sort();
    const missing = makers.filter(
      (name) => !login.roles.includes(name) || !login.policies.includes(name),
    );

    expect(
      missing,
      `${missing.length} names that a chain stack makes are not in ${localLoginPath} as both a role and a policy: ${missing.join(", ")}. Add each name to the file, as a role and as a policy, or remove its stack.`,
    ).toEqual([]);
  });
});
