import { join } from "node:path";
import type { Runner } from "../runtime/index.js";
import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import { bootstrapLogin } from "./openbao-local-login-bootstrap.js";
import { StateGuard } from "./openbao-local-login-guard.js";
import {
  applyVaultStack,
  portListens,
  waitForPort,
} from "./openbao-local-login-stack.js";
import type { StateFiles } from "./openbao-local-login-state.js";
import type { StepResult } from "./openbao-local-chain-actions.js";

export interface StackTarget {
  name: string;
  directory: string;
  expectedName: string;
  variables?: Record<string, string>;
}

export interface ApplyDeps {
  runner: Runner;
  calls: ProofCalls;
  root: string;
  stateRoot: string;
  files: StateFiles;
  print: (line: string) => void;
}

export const guardRefusal =
  "applies only to the cluster that expected_cluster_name names";

async function loginToken(calls: ProofCalls): Promise<string> {
  const login = await bootstrapLogin(calls);
  if (!login.accepted) {
    throw new Error(
      `The bootstrap login was refused: ${login.reason}. Nothing is applied.`,
    );
  }
  return login.token;
}

export async function applyStack(
  deps: ApplyDeps,
  target: StackTarget,
): Promise<StepResult> {
  const token = await loginToken(deps.calls);
  const stateDirectory = join(deps.stateRoot, target.name);
  const guard = new StateGuard(
    deps.calls,
    deps.root,
    stateDirectory,
    deps.files,
    target.directory,
  );
  try {
    const applied = await applyVaultStack({
      runner: deps.runner,
      calls: deps.calls,
      root: deps.root,
      stateDirectory,
      apply: true,
      token,
      print: deps.print,
      waitForPort,
      portListens,
      checkPlan: (file) => guard.refuseIn(file, [token]),
      directory: target.directory,
      variables: target.variables ?? {},
      expectedName: target.expectedName,
    });
    return {
      result: applied.applied ? "applied" : "planned",
      message: `${target.name}: ${applied.summary}`,
    };
  } catch (error) {
    const reason = reasonOf(error);
    if (reason.includes(guardRefusal)) {
      return { result: "refused", message: reason };
    }
    throw error;
  }
}
