import {
  CommandError,
  type Command,
  type CliDeps,
  type CommandHelp,
} from "../runtime/index.js";
import { recordHookTime } from "./hook-time.js";

/** What a hook did: text for the host and the exit code it signals with. */
export interface HookResult {
  code?: number;
  stdout?: string;
  stderr?: string;
}

export interface HookContext {
  deps: CliDeps;
  /** The JSON the host sent on stdin; undefined when stdin was empty or not JSON. */
  payload: unknown;
  /** The flags the hook declared, as parsed. */
  options: Readonly<Record<string, string | boolean>>;
  /** The one positional argument, for a hook that declares an operand such as a mode. */
  operand: string | undefined;
}

/** Parses stdin as JSON, treating empty or malformed input as no payload. */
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

/** Prints a hook's output and returns the exit code it signals with. */
function passOutput(deps: CliDeps, result: HookResult): number {
  if (result.stdout) {
    deps.stdout(result.stdout);
  }
  if (result.stderr) {
    deps.stderr(result.stderr);
  }
  return result.code ?? 0;
}

/** A hook that broke: names the fault on stderr and returns the code it fails with, 0 unless it enforces. */
function failed(
  deps: CliDeps,
  name: string,
  error: unknown,
  options: Readonly<Record<string, string | boolean>>,
  faultCode: number,
): number {
  const reason = error instanceof Error ? error.message : String(error);
  const hint =
    error instanceof CommandError
      ? ""
      : " (unexpected; fixing it is on the harness)";
  const code = options["strict"] === true ? 1 : faultCode;
  deps.stderr(
    `[hook:${name}] ${code === 0 ? "failed open" : "failed"}: ${reason}${hint}\n`,
  );
  return code;
}

export interface HookShape {
  flags?: Record<string, "string" | "boolean">;
  payload?: boolean;
  /** Names the one positional argument, such as the feedback hook's mode. */
  operand?: string;
  /**
   * The exit code when the hook itself breaks, instead of failing open with 0.
   * A hook that enforces (the guard) sets 1, which the host treats as
   * non-blocking but shows, so a broken enforcer is never silent.
   */
  faultCode?: number;
  /** The help record `--help` reads for the command; every hook carries one. */
  help: CommandHelp;
}

/**
 * Wraps a hook as a command. The host speaks stdin JSON, exit code, stdout and
 * stderr. A hook that breaks unexpectedly fails open: it reports on stderr and
 * exits 0, so a harness fault never blocks the session, unless it declares a
 * `faultCode`. A check that must not
 * pass when it cannot run (mise, CI) adds --strict, which exits 1 instead. A
 * hook with flags of its own declares them in `flags`; one that ignores the
 * host's JSON sets `payload: false`, so a run by hand never waits on stdin.
 */
export function hookCommand(
  name: string,
  summary: string,
  handler: (context: HookContext) => Promise<HookResult>,
  { flags = {}, payload = true, operand, faultCode = 0, help }: HookShape,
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
        code = failed(deps, name, error, options, faultCode);
      }
      // Every run, a fault included, hands its CPU meter over once; it is read only while hook-server is on (#2354).
      const meter = deps.cpuMs;
      if (meter !== undefined) {
        await recordHookTime(deps, name, given, seen.payload, meter);
      }
      return code;
    },
  };
}
