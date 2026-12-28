import {
  CommandError,
  CommandTimeoutError,
  type RunResult,
  type Runner,
} from "../runtime/index.js";
import {
  loginAccount,
  proofContext,
  proofNamespace,
  proofPod,
  serverEnv,
} from "./openbao-local-login-names.js";

export function redact(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "<address>")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/g, "<address>")
    .replace(/\bhv[sbr]\.\S+/g, "<token>");
}

export function reasonOf(error: unknown): string {
  return redact(error instanceof Error ? error.message : String(error));
}

function failedResult(error: unknown): RunResult {
  if (
    error instanceof CommandError &&
    !(error instanceof CommandTimeoutError)
  ) {
    return error.result;
  }
  throw error;
}

export function runEnvironment(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("VAULT_")),
  );
}

function firstLine(text: string): string {
  return (
    text
      .split("\n")
      .find((line) => line.trim() !== "")
      ?.trim() ?? "no output"
  );
}

export function failure(label: string, result: RunResult): Error {
  return new Error(
    `${label} failed with exit code ${result.code}: ${redact(firstLine(result.stderr))}`,
  );
}

export class ProofCalls {
  constructor(private readonly runner: Runner) {}

  async podRun(script: string, input?: string): Promise<RunResult> {
    try {
      return await this.runner.run(
        "kubectl",
        [
          "--context",
          proofContext,
          "exec",
          "--stdin",
          "--namespace",
          proofNamespace,
          proofPod,
          "--",
          "sh",
          "-c",
          script,
        ],
        input === undefined ? { capture: true } : { capture: true, input },
      );
    } catch (error) {
      return failedResult(error);
    }
  }

  async podText(script: string): Promise<string> {
    const result = await this.podRun(script);
    if (result.code !== 0) {
      throw failure("exec", result);
    }
    return result.stdout;
  }

  async bao(args: string[], token: string): Promise<string> {
    const result = await this.podRun(
      `read -r BAO_TOKEN && export BAO_TOKEN && ${serverEnv()} bao ${args.join(" ")}`,
      `${token}\n`,
    );
    if (result.code !== 0) {
      throw failure(`bao ${args[0]}`, result);
    }
    return result.stdout;
  }

  kubectl(verb: string, args: string[]): Promise<string> {
    return this.call(verb, "kubectl", ["--context", proofContext, ...args]);
  }

  helm(verb: string, args: string[]): Promise<string> {
    return this.call(verb, "helm", args);
  }

  tofu(verb: string, env: NodeJS.ProcessEnv, args: string[]): Promise<string> {
    return this.call(verb, "tofu", args, env);
  }

  async call(
    verb: string,
    command: string,
    args: string[],
    env?: NodeJS.ProcessEnv,
  ): Promise<string> {
    const result = await this.raw(
      command,
      args,
      env === undefined ? {} : { env },
    );
    if (result.code !== 0) {
      throw failure(`${command} ${verb}`, result);
    }
    return result.stdout;
  }

  async raw(
    command: string,
    args: string[],
    options: { input?: string; env?: NodeJS.ProcessEnv } = {},
  ): Promise<RunResult> {
    try {
      return await this.runner.run(command, args, {
        capture: true,
        ...options,
      });
    } catch (error) {
      return failedResult(error);
    }
  }
}

export async function makeAccount(calls: ProofCalls): Promise<void> {
  try {
    await calls.kubectl("create serviceaccount", [
      "create",
      "serviceaccount",
      loginAccount,
      "--namespace",
      proofNamespace,
    ]);
  } catch (error) {
    throw new Error(
      `${reasonOf(error)}. The login account is made in namespace ${proofNamespace} after the install of step 2, so check that the install made that namespace in ${proofContext}.`,
    );
  }
}

export async function removeAccount(calls: ProofCalls): Promise<void> {
  try {
    await calls.kubectl("delete serviceaccount", [
      "delete",
      "serviceaccount",
      loginAccount,
      "--namespace",
      proofNamespace,
      "--wait=true",
    ]);
  } catch (error) {
    throw new Error(
      `${reasonOf(error)}. Remove the account by hand with kubectl --context ${proofContext} --namespace ${proofNamespace} delete serviceaccount ${loginAccount}.`,
    );
  }
}
