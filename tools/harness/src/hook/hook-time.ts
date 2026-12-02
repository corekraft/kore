import { join } from "node:path";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { HOOK_TIMES_FILE, hookTimeLine } from "./hook-time-file.js";

export const HOOK_SERVER_FLAG = "hook-server";

export function hookTimeName(
  name: string,
  operand: string | undefined,
): string {
  return operand === undefined ? name : `${name}:${operand}`;
}

const EXPECTED_FS_CODES: readonly string[] = ["ENOENT", "EACCES", "EROFS"];

function fsCodeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

function sessionOf(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  const session = (payload as { session_id?: unknown }).session_id;
  return typeof session === "string" && session !== "" ? session : undefined;
}

export async function recordHookTime(
  deps: CliDeps,
  name: string,
  operand: string | undefined,
  payload: unknown,
  meter: () => number,
): Promise<void> {
  try {
    if (!(await localFlagOn(deps.fs, await deps.root(), HOOK_SERVER_FLAG))) {
      return;
    }
    const cpuMs = Math.round(meter() * 10) / 10;
    const main = await mainRoot(deps);
    if (main === undefined) {
      return;
    }
    const session = sessionOf(payload);
    await deps.fs.appendFile(
      join(main, HOOK_TIMES_FILE),
      hookTimeLine({
        at: deps.clock.now().toISOString(),
        hook: hookTimeName(name, operand),
        cpuMs,
        ...(session === undefined ? {} : { session }),
      }),
    );
  } catch (error) {
    const code = fsCodeOf(error);
    if (code !== undefined && EXPECTED_FS_CODES.includes(code)) {
      return;
    }
    const reason = error instanceof Error ? error.message : String(error);
    const hint =
      code === undefined ? "" : " (unexpected; check .kore/state is writable)";
    deps.stderr(`[hook:${name}] timing not recorded: ${reason}${hint}\n`);
  }
}
