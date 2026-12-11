import {
  CommandError,
  type Command,
  type CliDeps,
  type CommandHelp,
} from "../runtime/index.js";
import { recordHookTime } from "./hook-time.js";

export interface HookResult {
  code?: number;
  stdout?: string;
  stderr?: string;
}

export interface HookContext {
  deps: CliDeps;
  payload: unknown;
  options: Readonly<Record<string, string | boolean>>;
  operand: string | undefined;
}

export async function readPayload(deps: CliDeps): Promise<unknown> {
  const text = await deps.stdin();
  if (text.trim() === "") {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function passOutput(deps: CliDeps, result: HookResult): number {
  if (result.stdout) {
    deps.stdout(result.stdout);
  }
  if (result.stderr) {
    deps.stderr(result.stderr);
  }
  return result.code ?? 0;
}

function failed(
  deps: CliDeps,
  name: string,
  error: unknown,
  options: Readonly<Record<string, string | boolean>>,
  fault: { code: number; hint: string | undefined },
): number {
  const reason = error instanceof Error ? error.message : String(error);
  const hint =
    error instanceof CommandError
      ? ""
      : " (unexpected; fixing it is on the harness)";
  const code =
    options["strict"] === true ? Math.max(1, fault.code) : fault.code;
  const recovery =
    code === 0 || fault.hint === undefined ? "" : `. Fix: ${fault.hint}`;
  deps.stderr(
    `[hook:${name}] ${code === 0 ? "failed open" : "failed"}: ${reason}${hint}${recovery}\n`,
  );
  return code;
}

export interface HookShape {
  flags?: Record<string, "string" | "boolean">;
  payload?: boolean;
  operand?: string;
  faultCode?: number;
  faultHint?: string;
  help: CommandHelp;
}

export function hookCommand(
  name: string,
  summary: string,
  handler: (context: HookContext) => Promise<HookResult>,
  {
    flags = {},
    payload = true,
    operand,
    faultCode = 0,
    faultHint,
    help,
  }: HookShape,
): Command {
  return {
    summary,
    options: { ...flags, strict: "boolean" },
    ...(operand === undefined ? {} : { operand }),
    help,
    async run({ deps, options, operand: given }) {
      const seen: { payload?: unknown } = {};
      let code: number;
      try {
        seen.payload = payload ? await readPayload(deps) : undefined;
        code = passOutput(
          deps,
          await handler({
            deps,
            options,
            operand: given,
            payload: seen.payload,
          }),
        );
      } catch (error) {
        code = failed(deps, name, error, options, {
          code: faultCode,
          hint: faultHint,
        });
      }
      const meter = deps.cpuMs;
      if (meter !== undefined) {
        await recordHookTime(deps, name, given, seen.payload, meter);
      }
      return code;
    },
  };
}
