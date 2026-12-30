import type { Runner } from "../runtime/index.js";
import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import { portListens, waitForPort } from "./openbao-local-login-stack.js";
import {
  proofContext,
  proofNamespace,
  proofService,
  vaultPort,
} from "./openbao-local-login-names.js";
import {
  madeUpAccount,
  writeMadeUpValues,
  type MadeUpOutcome,
  type OpenBaoAnswer,
  type OpenBaoPost,
  type WrittenPaths,
} from "./openbao-made-up-values.js";
import type { StepResult } from "./openbao-local-chain-actions.js";

export type { WrittenPaths } from "./openbao-made-up-values.js";

export const madeUpNamespace = "kore-made-up";
export const madeUpAudience = "openbao";
const alreadyMade = /AlreadyExists|already exists/;

export type WithAddress = <T>(
  use: (address: string) => Promise<T>,
) => Promise<T>;

export interface MadeUpStepDeps {
  calls: ProofCalls;
  withAddress: WithAddress;
  postAt?: (address: string) => OpenBaoPost;
  print: (line: string) => void;
  written?: WrittenPaths | undefined;
}

export function httpPost(address: string): OpenBaoPost {
  return async (path, body, token) => {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (token !== undefined) {
      headers["X-Vault-Token"] = token;
    }
    let response: Response;
    try {
      response = await fetch(`${address}/v1/${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
    } catch (error) {
      throw new Error(
        `The write to ${path} at ${address} failed: ${reasonOf(error)}. Nothing is written past this point. Check that the port forward to the OpenBao service is open, then run the chain again.`,
      );
    }
    const answer: OpenBaoAnswer = {
      status: response.status,
      body: await response.json().catch(() => undefined),
    };
    return answer;
  };
}

export function forwardedAddress(runner: Runner): WithAddress {
  return async (use) => {
    if (await portListens(vaultPort)) {
      throw new Error(
        `Port ${vaultPort} on 127.0.0.1 already has a listener. The port forward to the OpenBao service cannot take that port, and the made-up login token would reach the other listener. Stop the process that listens on port ${vaultPort}, then run the chain again.`,
      );
    }
    const forward = new AbortController();
    const running = runner.run(
      "kubectl",
      [
        "--context",
        proofContext,
        "port-forward",
        "--namespace",
        proofNamespace,
        `service/${proofService}`,
        `${vaultPort}:8200`,
      ],
      { capture: true, signal: forward.signal },
    );
    const stopped = running.then(() => {
      throw new Error(
        `The port forward to the OpenBao service stopped before the made-up values were written. Run the chain again, and check that the service ${proofService} exists in namespace ${proofNamespace} on ${proofContext}.`,
      );
    });
    stopped.catch(() => undefined);
    try {
      await Promise.race([waitForPort(vaultPort), stopped]);
      return await Promise.race([
        use(`http://127.0.0.1:${vaultPort}`),
        stopped,
      ]);
    } finally {
      forward.abort();
    }
  };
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
        `${reason}. The made-up values login needs the namespace ${madeUpNamespace} and its service account ${madeUpAccount}, which the made-up role binds. Nothing is written.`,
      );
    }
  }
}

async function ensureMadeUpAccount(calls: ProofCalls): Promise<void> {
  await createOnce(calls, "create namespace", [
    "create",
    "namespace",
    madeUpNamespace,
  ]);
  await createOnce(calls, "create serviceaccount", [
    "create",
    "serviceaccount",
    madeUpAccount,
    "--namespace",
    madeUpNamespace,
  ]);
}

async function tokenOfAccount(calls: ProofCalls): Promise<string> {
  const jwt = (
    await calls.kubectl("create token", [
      "create",
      "token",
      madeUpAccount,
      "--namespace",
      madeUpNamespace,
      "--audience",
      madeUpAudience,
    ])
  ).trim();
  if (jwt === "") {
    throw new Error(
      `No token came back for the account ${madeUpAccount} in namespace ${madeUpNamespace}, so nothing is written. Check that the made-up-role stack applied, and that the account exists on kore-local.`,
    );
  }
  return jwt;
}

function resultOf(outcomes: readonly MadeUpOutcome[]): StepResult {
  const message = outcomes
    .map((outcome) => `${outcome.path}: ${outcome.outcome}`)
    .join(" ");
  const refused = outcomes.some((outcome) =>
    outcome.outcome.startsWith("refused"),
  );
  return { result: refused ? "refused" : "written", message };
}

export async function writeMadeUpStep(
  deps: MadeUpStepDeps,
): Promise<StepResult> {
  await ensureMadeUpAccount(deps.calls);
  const jwt = await tokenOfAccount(deps.calls);
  const makePost = deps.postAt ?? httpPost;
  const outcomes = await deps.withAddress((address) =>
    writeMadeUpValues(
      { post: makePost(address), print: deps.print, written: deps.written },
      jwt,
    ),
  );
  return resultOf(outcomes);
}
