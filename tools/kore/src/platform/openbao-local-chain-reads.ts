import type { StepResult } from "./openbao-local-chain-actions.js";
import { madeUpNamespace } from "./openbao-local-chain-made-up.js";
import {
  bootstrapLogin,
  loginWithToken,
  type LoginCalls,
} from "./openbao-local-login-bootstrap.js";
import {
  reasonOf,
  redact,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import { loginAudience, loginSeconds } from "./openbao-local-login-names.js";
import { madeUpAccount } from "./openbao-made-up-values.js";

export type ReadCalls = Pick<ProofCalls, "kubectl" | "bao" | "podRun">;

export interface ReadDeps {
  calls: ReadCalls;
  policyFile: () => Promise<string>;
}

export const bootstrapPolicyName = "bootstrap";
const wayBack = "Way back: mise run secrets-local-chain-way-back";

type Outcome = { ok: true; value: StepResult } | { ok: false; message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function otherAccountToken(calls: LoginCalls): Promise<string> {
  return (
    await calls.kubectl("create token", [
      "create",
      "token",
      madeUpAccount,
      "--namespace",
      madeUpNamespace,
      "--audience",
      loginAudience,
    ])
  ).trim();
}

async function readsOf(deps: ReadDeps, token: string): Promise<StepResult> {
  const read = await deps.calls.bao(
    ["policy", "read", bootstrapPolicyName],
    token,
  );
  const expected = await deps.policyFile();
  if (read.trim() !== expected.trim()) {
    throw new Error(
      `The policy ${bootstrapPolicyName} read back differs from the policy file. Nothing is written. ${wayBack}`,
    );
  }
  const other = await loginWithToken(
    deps.calls,
    await otherAccountToken(deps.calls),
  );
  if (other.accepted) {
    throw new Error(
      `The login with the service account ${madeUpAccount} in ${madeUpNamespace} was accepted. It must be refused, because only the bootstrap account may log in. Nothing is written. ${wayBack}`,
    );
  }
  return {
    result: "read",
    message: `The operator login works. The policy ${bootstrapPolicyName} equals the file. The login with ${madeUpAccount} is refused: ${other.reason}`,
  };
}

async function attempt(deps: ReadDeps, token: string): Promise<Outcome> {
  try {
    return { ok: true, value: await readsOf(deps, token) };
  } catch (error) {
    return { ok: false, message: redact(messageOf(error), token) };
  }
}

async function revokeMessage(
  calls: ReadCalls,
  token: string,
): Promise<string | undefined> {
  try {
    await calls.bao(["token", "revoke", "-self"], token);
    return undefined;
  } catch (error) {
    return redact(reasonOf(error), token);
  }
}

export async function readFirstStart(deps: ReadDeps): Promise<StepResult> {
  const login = await bootstrapLogin(deps.calls).catch((error: unknown) => {
    throw new Error(`${reasonOf(error)}. ${wayBack}`);
  });
  if (!login.accepted) {
    throw new Error(
      `The operator login was refused: ${redact(login.reason)}. ${wayBack}`,
    );
  }
  const outcome = await attempt(deps, login.token);
  const notRevoked = await revokeMessage(deps.calls, login.token);
  const revoke =
    notRevoked === undefined
      ? undefined
      : `The login token was not revoked: ${notRevoked}. It expires on its own after ${loginSeconds} seconds. ${wayBack}`;
  if (!outcome.ok) {
    throw new Error(
      revoke === undefined ? outcome.message : `${outcome.message} ${revoke}`,
    );
  }
  if (revoke !== undefined) {
    throw new Error(revoke);
  }
  return outcome.value;
}
