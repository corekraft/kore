import { reasonOf } from "./openbao-local-login-calls.js";
import { isFinalFailure, noNewStartLine } from "./openbao-local-chain-final.js";
import type { StepContext, StepResult } from "./openbao-local-chain-actions.js";
import {
  stepKey,
  type ChainAction,
  type ChainStep,
} from "./openbao-local-chain-steps.js";

export interface ChainRecord {
  hasPassed: (key: string) => boolean;
  markPassed: (key: string) => Promise<void>;
  hasWritten: (path: string) => boolean;
  markWritten: (path: string) => Promise<void>;
}

export interface ChainRunOptions {
  steps: readonly ChainStep[];
  record: ChainRecord;
  run: (action: ChainAction, context: StepContext) => Promise<StepResult>;
  print: (line: string) => void;
}

export type ChainOutcome =
  | { status: "complete" }
  | { status: "stopped"; step: ChainStep; final: boolean };

type Attempt =
  | { passed: true; message: string }
  | { passed: false; reason: string; final: boolean };

async function attempt(
  run: ChainRunOptions["run"],
  step: ChainStep,
  context: StepContext,
): Promise<Attempt> {
  let outcome: StepResult;
  try {
    outcome = await run(step.action, context);
  } catch (error) {
    const reason = reasonOf(error);
    return { passed: false, reason, final: isFinalFailure(reason) };
  }
  if (isFinalFailure(outcome.message)) {
    return { passed: false, reason: outcome.message, final: true };
  }
  if (outcome.result !== step.expect) {
    return {
      passed: false,
      reason: `the expected result is ${step.expect}, and the step gave ${outcome.result}. ${outcome.message}`,
      final: false,
    };
  }
  return { passed: true, message: outcome.message };
}

function stopped(
  options: ChainRunOptions,
  step: ChainStep,
  reason: string,
  final: boolean,
): ChainOutcome {
  if (final) {
    options.print(noNewStartLine(reason));
  } else {
    options.print(
      `step ${step.number} ${step.name} stopped: ${reason}\nThe store is kept. To start again, run mise run secrets-local-chain -- --apply. The run begins at step ${step.number} ${step.name}, and the steps that passed stay passed.`,
    );
  }
  return { status: "stopped", step, final };
}

export async function runChain(
  options: ChainRunOptions,
): Promise<ChainOutcome> {
  const context: StepContext = {
    written: {
      has: (path) => options.record.hasWritten(path),
      mark: (path) => options.record.markWritten(path),
    },
  };
  for (const step of options.steps) {
    const key = stepKey(step);
    if (options.record.hasPassed(key)) {
      options.print(
        `step ${step.number} ${step.name}: passed in an earlier start`,
      );
      continue;
    }
    options.print(`step ${step.number} ${step.name}: ${step.action}`);
    const outcome = await attempt(options.run, step, context);
    if (!outcome.passed) {
      return stopped(options, step, outcome.reason, outcome.final);
    }
    options.print(
      `step ${step.number} ${step.name}: ${step.expect}. ${outcome.message}`,
    );
    await options.record.markPassed(key);
  }
  options.print(
    "Every step gave its expected result. The record stays, so a later start changes nothing.",
  );
  return { status: "complete" };
}
