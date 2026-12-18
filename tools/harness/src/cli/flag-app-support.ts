import type { CommandContext } from "../runtime/index.js";
import {
  flagAppClient,
  type FlagAppConnection,
  type FlagAppOutcome,
  type FlagAppWrite,
  type Refusal,
} from "./flag-app-client.js";

export const FAILED = 1;
const URL_VARIABLE = "KORE_FLAG_SERVICE_URL";
const TOKEN_VARIABLE = "KORE_FLAG_SERVICE_TOKEN";

export function optionOf(
  context: CommandContext,
  key: string,
): string | undefined {
  const value = context.options[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

export function connectionOf(
  env: Readonly<Record<string, string | undefined>>,
): FlagAppConnection {
  return {
    baseUrl: trimmed(env[URL_VARIABLE] ?? ""),
    token: trimmed(env[TOKEN_VARIABLE] ?? ""),
    fetch: globalThis.fetch,
    newKey: () => crypto.randomUUID(),
  };
}

export function settingProblem(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  if (trimmed(env[URL_VARIABLE] ?? "") === "") {
    return `${URL_VARIABLE} is not set. Set it to the flag service's address, such as https://flags.example.test, then run the command again.`;
  }
  if (trimmed(env[TOKEN_VARIABLE] ?? "") === "") {
    return `${TOKEN_VARIABLE} is not set. Set it to a bearer token that the flag service accepts, then run the command again.`;
  }
  return undefined;
}

export async function sendCall(
  context: CommandContext,
  call: { route: FlagAppWrite; body: unknown },
  onAnswer?: (context: CommandContext, answer: unknown) => Promise<number>,
): Promise<number> {
  const { deps } = context;
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).write(
    call.route,
    call.body,
  );
  const code = printOutcome(context, outcome);
  if (outcome.ok && onAnswer !== undefined) {
    return onAnswer(context, outcome.body);
  }
  return code;
}

export function printOutcome(
  context: CommandContext,
  outcome: FlagAppOutcome,
): number {
  if (outcome.ok) {
    context.deps.stdout(`${JSON.stringify(outcome.body)}\n`);
    return 0;
  }
  return printRefusal(context, outcome.refusal);
}

export function printRefusal(
  context: CommandContext,
  refusal: Refusal,
): number {
  const { deps, json } = context;
  const next = nextStepOf(refusal);
  if (json) {
    deps.stderr(
      `${JSON.stringify({ code: refusal.code, message: refusal.message, next })}\n`,
    );
  } else {
    deps.stderr(`${refusal.code}: ${refusal.message}\n${next}\n`);
  }
  return FAILED;
}

function nextStepOf(refusal: Refusal): string {
  if (refusal.status === 401 || refusal.status === 403) {
    return `Next: set ${TOKEN_VARIABLE} to a token that the flag service accepts, then run the command again.`;
  }
  if (refusal.code === "UNREACHABLE") {
    return `Next: check ${URL_VARIABLE} and the network, then run the command again.`;
  }
  if (refusal.retry) {
    return "Next: wait, then run the same command again.";
  }
  return "Next: change the call to match the message, then run the command again.";
}

function trimmed(value: string): string {
  return value.trim().replace(/\/+$/, "");
}
