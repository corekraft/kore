import type { StepResult } from "./openbao-local-chain-actions.js";
import { bootstrapLogin } from "./openbao-local-login-bootstrap.js";
import {
  reasonOf,
  redact,
  type ProofCalls,
} from "./openbao-local-login-calls.js";
import {
  loginAudience,
  loginMount,
  loginRole,
  loginSeconds,
  proofNamespace,
  serverEnv,
} from "./openbao-local-login-names.js";

export type ReadCalls = Pick<ProofCalls, "kubectl" | "bao" | "podRun">;

export interface ReadDeps {
  calls: ReadCalls;
  policyFile: () => Promise<string>;
}

export const bootstrapPolicyName = "bootstrap";
const wrongAccountRefusal = "service account name not authorized";
const wrongAccount = "default";
const wrongAccountName = `the service account ${wrongAccount} in namespace ${proofNamespace}`;
const wrongAccountSeconds = "600s";
const wayBack = "Way back: mise run secrets-local-chain-way-back";

type Outcome = { ok: true; value: StepResult } | { ok: false; message: string };

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function otherAccountToken(calls: ReadCalls): Promise<string> {
  return (
    await calls.kubectl("create token", [
      "create",
      "token",
      wrongAccount,
      "--namespace",
      proofNamespace,
      "--audience",
      loginAudience,
      "--duration",
      wrongAccountSeconds,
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
  const refusal = await wrongAccountLoginRefusal(
    deps.calls,
    await otherAccountToken(deps.calls),
  );
  return {
    result: "read",
    message: `The operator login works. The policy ${bootstrapPolicyName} equals the file. The login with ${wrongAccountName} is refused: ${refusal}`,
  };
}

async function wrongAccountLoginRefusal(
  calls: ReadCalls,
  jwt: string,
): Promise<string> {
  const answer = await calls.podRun(
    `${serverEnv()} bao write -format=json auth/${loginMount}/login role=${loginRole} jwt=-`,
    jwt,
  );
  if (answer.code === 0) {
    throw new Error(
      `The login with ${wrongAccountName} was accepted. It must be refused, because only the bootstrap account may log in. Nothing is written. ${wayBack}`,
    );
  }
  const line = answer.stderr
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text.includes(wrongAccountRefusal));
  if (line === undefined) {
    throw new Error(
      `The login with ${wrongAccountName} was refused with another reason: ${redact(answer.stderr.trim(), jwt)}. The refusal that this read wants is "${wrongAccountRefusal}". Nothing is written. ${wayBack}`,
    );
  }
  return redact(line, jwt);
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
