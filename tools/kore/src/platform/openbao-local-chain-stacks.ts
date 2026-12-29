import type { Repository } from "../config/index.js";
import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import { applyStack, type ApplyDeps } from "./openbao-local-chain-apply.js";
import { loginNamesOf, type LoginNames } from "../security/index.js";
import {
  vaultExpectedName,
  vaultStack,
  type StepResult,
} from "./openbao-local-chain-actions.js";

export const credentialStack = {
  name: "credential-provider",
  directory: "infra/tofu/stacks/credential-provider",
};
export const secretsApiStack = {
  name: "secrets-api",
  directory: "infra/tofu/stacks/secrets-api",
};
export const credentialNamespace = "kore-credential-provider";
export const credentialAccount = "credential-provider";
export const secretsApiAccount = "secrets-api";
export const secretsApiNamespace = "kore-secrets-api";
const secretsApiPrefix = "secrets-api-";
const alreadyMade = /AlreadyExists|already exists/;

export function applyVault(
  deps: ApplyDeps,
  expectedName: string,
): Promise<StepResult> {
  return applyStack(deps, { ...vaultStack, expectedName });
}

export function suborgsOf(names: LoginNames): string[] {
  return names.roles
    .filter((role) => role.startsWith(secretsApiPrefix))
    .map((role) => role.slice(secretsApiPrefix.length));
}

async function createOnce(
  calls: ProofCalls,
  verb: string,
  args: string[],
): Promise<void> {
  try {
    await calls.kubectl(verb, args);
  } catch (error) {
    const reason = reasonOf(error);
    if (!alreadyMade.test(reason)) {
      throw new Error(
        `${reason}. The ordinary login as the role kore-credential-provider needs the namespace ${credentialNamespace} and its service account ${credentialAccount}. Nothing else is applied.`,
      );
    }
  }
}

async function ensureCredentialAccount(calls: ProofCalls): Promise<void> {
  await createOnce(calls, "create namespace", [
    "create",
    "namespace",
    credentialNamespace,
  ]);
  await createOnce(calls, "create serviceaccount", [
    "create",
    "serviceaccount",
    credentialAccount,
    "--namespace",
    credentialNamespace,
  ]);
}

export async function applyCredentialStack(
  deps: ApplyDeps,
): Promise<StepResult> {
  await ensureCredentialAccount(deps.calls);
  return applyStack(deps, {
    ...credentialStack,
    expectedName: vaultExpectedName,
    variables: { suborgs: "[]" },
  });
}

export async function applySecretsApi(
  deps: ApplyDeps,
  repository: Repository,
): Promise<StepResult> {
  const names = await loginNamesOf(repository.root, repository.environment);
  return applyStack(deps, {
    ...secretsApiStack,
    expectedName: vaultExpectedName,
    variables: {
      suborgs: JSON.stringify(suborgsOf(names)),
      service_account_name: secretsApiAccount,
      service_account_namespace: secretsApiNamespace,
    },
  });
}
