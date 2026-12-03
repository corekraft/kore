import {
  CommandError,
  type RunOptions,
  type RunResult,
  type Runner,
} from "../runtime/index.js";
import type { Scope } from "./suborg-openbao-cluster.live.js";

export type Reply = { stdout?: string; stderr?: string; code?: number } | Error;

export interface Call {
  command: string;
  args: readonly string[];
  input: string | undefined;
}

export type Answer = (call: Call) => Reply | undefined;

export const context = ["--context", "kore-local"];

export const token = "hvs.CAESIExampleOnlyNotARealToken";

const scriptPrefix = "read -r VAULT_TOKEN; export VAULT_TOKEN; ";

export function baoScript(call: Call): string | undefined {
  if (call.command !== "kubectl" || !call.args.includes("exec")) {
    return undefined;
  }
  const script = call.args[call.args.length - 1] ?? "";
  return script.startsWith(scriptPrefix)
    ? script.slice(scriptPrefix.length)
    : undefined;
}

export function fakeCluster(answer: Answer): {
  runner: Runner;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(
      command: string,
      args: readonly string[],
      options?: RunOptions,
    ): Promise<RunResult> {
      const call = { command, args, input: options?.input };
      calls.push(call);
      const reply = answer(call);
      if (reply === undefined) {
        throw new Error(
          `the fake cluster has no answer for: ${command} ${args.join(" ")}`,
        );
      }
      if (reply instanceof Error) {
        throw reply;
      }
      const result = {
        stdout: reply.stdout ?? "",
        stderr: reply.stderr ?? "",
        code: reply.code ?? 0,
      };
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    },
  };
  return { runner, calls };
}

export function openbao(replies: Record<string, Reply>): Answer {
  return (call) => {
    const script = baoScript(call);
    return script === undefined ? undefined : replies[script];
  };
}

export function kube(match: (joined: string) => Reply | undefined): Answer {
  return (call) =>
    call.command === "kubectl" && !call.args.includes("exec")
      ? match(call.args.join(" "))
      : undefined;
}

export function answers(...list: Answer[]): Answer {
  return (call) => {
    for (const answer of list) {
      const reply = answer(call);
      if (reply !== undefined) {
        return reply;
      }
    }
    return undefined;
  };
}

export function scriptsOf(calls: readonly Call[]): string[] {
  return calls
    .map(baoScript)
    .filter((script): script is string => script !== undefined);
}

export function scopeFor(runner: Runner): Scope {
  return { runner, base: context, token };
}
