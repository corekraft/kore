import { vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import type { StackOptions } from "./openbao-local-login-stack.js";

export interface Recorded {
  line: string;
  env?: NodeJS.ProcessEnv | undefined;
}

export interface Change {
  address: string;
  actions: string[];
}

export interface Plan {
  actions: string[][];
  secondPlanCode?: number;
  secondChanges?: Change[];
  planFailure?: string;
}

export const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
export const token = "hvs.stack-token";

function planJson(changes: Change[]): string {
  return JSON.stringify({
    resource_changes: changes.map(({ address, actions }) => ({
      address,
      change: { actions },
    })),
  });
}

function firstChanges(actions: string[][]): Change[] {
  return actions.map((change, index) => ({
    address: `vault_mount.item${index}`,
    actions: change,
  }));
}

function answer(line: string, plan: Plan): RunResult {
  if (line.includes("get configmap")) {
    return ok("ca-pem\n");
  }
  if (line.includes(" show ")) {
    return line.includes("second-plan")
      ? ok(planJson(plan.secondChanges ?? []))
      : ok(planJson(firstChanges(plan.actions)));
  }
  if (line.includes("-detailed-exitcode")) {
    return { stdout: "", stderr: "", code: plan.secondPlanCode ?? 0 };
  }
  if (plan.planFailure !== undefined && line.includes(" plan ")) {
    return { stdout: "", stderr: plan.planFailure, code: 1 };
  }
  return ok();
}

export function stackWith(
  plan: Plan,
  forwardStderr?: string,
): { runner: Runner; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const runner = {
    run: async (
      command: string,
      args: readonly string[],
      options?: { env?: NodeJS.ProcessEnv; signal?: AbortSignal },
    ): Promise<RunResult> => {
      const line = [command, ...args].join(" ");
      recorded.push({ line, env: options?.env });
      if (line.includes("port-forward")) {
        if (forwardStderr !== undefined) {
          throw new CommandError(command, args, {
            stdout: "",
            stderr: forwardStderr,
            code: 1,
          });
        }
        return new Promise<RunResult>((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () =>
              reject(
                new CommandError(command, args, {
                  stdout: "",
                  stderr: "",
                  code: 143,
                }),
              ),
            { once: true },
          );
        });
      }
      const result = answer(line, plan);
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    },
  } as unknown as Runner;
  return { runner, recorded };
}

export function optionsFor(
  runner: Runner,
  apply: boolean,
  overrides: Partial<StackOptions> = {},
): StackOptions {
  return {
    runner,
    calls: new ProofCalls(runner),
    root: "/repo",
    stateDirectory: "/scratch",
    apply,
    token,
    print: vi.fn(),
    waitForPort: vi.fn(async () => undefined),
    portListens: vi.fn(async () => false),
    checkPlan: vi.fn(async () => undefined),
    reportedName: vi.fn(async () => overrides.expectedName ?? "kore-local"),
    ...overrides,
  };
}
