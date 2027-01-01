import type { Repository } from "../config/index.js";
import { bootstrapLogin } from "./openbao-local-login-bootstrap.js";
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
export const madeUpStack = {
  name: "made-up-role",
  directory: "infra/tofu/stacks/made-up-role",
};
export const stateFolderNames: readonly string[] = [
  vaultStack.name,
  credentialStack.name,
  madeUpStack.name,
  secretsApiStack.name,
];
export const credentialNamespace = "kore-credential-provider";
export const credentialAccount = "credential-provider";
export const credentialPolicyName = "kore-credential-provider";
export const credentialSuborgs = ["acme", "globex"];
export const secretsApiAccount = "secrets-api";
export const secretsApiNamespace = "kore-secrets-api";
export const madeUpValue = "made-up-payments";
export const madeUpSuborgs = ["acme", "globex"];
export const secretsApiSuborgs = ["acme", "globex"];
const madeUpPrefix = "made-up-";
const secretsApiPrefix = "secrets-api-";
const secretsApiWorkersPrefix = "secrets-api-workers-";
const alreadyMade = /AlreadyExists|already exists/;
const workerPolicyPath = /secret\/data\/kore-workers\/([^/\s"]+)\/\+/g;

export function applyVault(
  deps: ApplyDeps,
  expectedName: string,
): Promise<StepResult> {
  return applyStack(deps, { ...vaultStack, expectedName });
}

export function secretsApiRolesOf(names: LoginNames): string[] {
  return names.roles.filter((role) => role.startsWith(secretsApiPrefix));
}

export function suborgsOf(names: LoginNames): string[] {
  for (const role of secretsApiRolesOf(names)) {
    if (role.startsWith(secretsApiWorkersPrefix)) {
      continue;
    }
    const suborg = role.slice(secretsApiPrefix.length);
    if (!secretsApiSuborgs.includes(suborg)) {
      throw new Error(
        `The role ${role} names the suborg ${suborg}, which is not in the declared list ${JSON.stringify(secretsApiSuborgs)} on kore-local. A role name gives no rights, and nothing is applied. Remove the role ${role}, or add ${suborg} to the declared list, then run the chain again.`,
      );
    }
  }
  return [...secretsApiSuborgs];
}

export function suborgsOfPolicy(rules: string): string[] {
  return [...rules.matchAll(workerPolicyPath)]
    .map((match) => match[1] ?? "")
    .sort();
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

async function readCredentialPolicy(calls: ProofCalls): Promise<string> {
  const login = await bootstrapLogin(calls);
  if (!login.accepted) {
    throw new Error(
      `The bootstrap login was refused: ${login.reason}. The policy ${credentialPolicyName} is not read, so the run stops here.`,
    );
  }
  return calls.bao(["policy", "read", credentialPolicyName], login.token);
}

export async function applyCredentialStack(
  deps: ApplyDeps,
): Promise<StepResult> {
  await ensureCredentialAccount(deps.calls);
  const applied = await applyStack(deps, {
    ...credentialStack,
    expectedName: vaultExpectedName,
    variables: { suborgs: JSON.stringify(credentialSuborgs) },
  });
  if (applied.result !== "applied") {
    return applied;
  }
  const named = suborgsOfPolicy(await readCredentialPolicy(deps.calls));
  const wanted = [...credentialSuborgs].sort();
  if (JSON.stringify(named) !== JSON.stringify(wanted)) {
    throw new Error(
      `The policy ${credentialPolicyName} in the store names the suborgs ${JSON.stringify(named)}, and it must name exactly ${JSON.stringify(wanted)}. An empty list names none, and then every read below kore-workers is denied. Nothing else is run. Correct the suborg list in the credential-provider stack, then run the chain again.`,
    );
  }
  return {
    result: applied.result,
    message: `${applied.message} The policy ${credentialPolicyName} names ${named.join(" and ")}.`,
  };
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

export async function applyMadeUpRole(
  deps: ApplyDeps,
  value: string = madeUpValue,
): Promise<StepResult> {
  if (!value.startsWith(madeUpPrefix)) {
    throw new Error(
      `The value ${JSON.stringify(value)} does not start with ${madeUpPrefix}. The made-up role takes only made-up values, such as ${madeUpValue}. Nothing is applied.`,
    );
  }
  return applyStack(deps, {
    ...madeUpStack,
    expectedName: vaultExpectedName,
    variables: {
      made_up_name: value,
      suborgs: JSON.stringify(madeUpSuborgs),
    },
  });
}
