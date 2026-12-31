import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  closeBootstrapLogin,
  openBootstrapLogin,
  pauseBootstrapLogin,
  type LoginOutcome,
} from "../security/index.js";
import type { StepResult } from "./openbao-local-chain-actions.js";
import { readBootstrapPolicy } from "./openbao-local-chain-policy.js";
import { readFirstStart } from "./openbao-local-chain-reads.js";
import { ProofCalls } from "./openbao-local-login-calls.js";

export interface ChainLogin {
  open: () => Promise<StepResult>;
  pause: () => Promise<StepResult>;
  close: () => Promise<StepResult>;
  readChecks: () => Promise<StepResult>;
}

function resultOf(outcome: LoginOutcome): StepResult {
  return {
    result: outcome.result ?? outcome.happened,
    message: outcome.message,
  };
}

export function chainLogin(repository: Repository, runner: Runner): ChainLogin {
  const calls = new ProofCalls(runner);
  return {
    open: async () => resultOf(await openBootstrapLogin(repository, runner)),
    pause: async () => resultOf(await pauseBootstrapLogin(repository, runner)),
    close: async () => resultOf(await closeBootstrapLogin(repository, runner)),
    readChecks: () =>
      readFirstStart({
        calls,
        policyFile: () => readBootstrapPolicy(repository.root),
      }),
  };
}
