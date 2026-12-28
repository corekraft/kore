import type { Runner } from "../runtime/index.js";
import {
  parseStates,
  type States,
} from "./openbao-bootstrap-removal-states.js";

export const namespace = "openbao";
export const pod = "openbao-0";
export const account = "openbao-bootstrap";

export interface ServiceAccountToken {
  serviceAccount: string;
  namespace: string;
  audience: string;
  duration: string;
}

export async function createToken(
  context: string,
  token: ServiceAccountToken,
  runner: Runner,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      token.namespace,
      "create",
      "token",
      token.serviceAccount,
      "--audience",
      token.audience,
      "--duration",
      token.duration,
    ],
    { capture: true },
  );
  return stdout.trim();
}

export async function runInPod(
  context: string,
  script: string,
  token: string,
  runner: Runner,
): Promise<States> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "exec",
      "-i",
      pod,
      "--",
      "sh",
      "-c",
      script,
    ],
    { capture: true, input: `${token}\n` },
  );
  return parseStates(stdout);
}

export async function removeAccount(
  context: string,
  runner: Runner,
): Promise<void> {
  await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "delete",
      "serviceaccount",
      account,
      "--ignore-not-found",
    ],
    { capture: true },
  );
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      context,
      "--namespace",
      namespace,
      "get",
      "serviceaccount",
      account,
      "--ignore-not-found",
      "--output",
      "name",
    ],
    { capture: true },
  );
  if (stdout.trim() !== "") {
    throw new Error(
      `The account ${account} still exists in namespace ${namespace}. Delete it, then run the removal again.`,
    );
  }
}
