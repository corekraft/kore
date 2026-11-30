// A hook run's CPU, written to the hook-times file beside the ledger so `flow hooks` can report what hooks cost a host (#2354).
// Only while hook-server is on in the local overlay: with it off, a hook run measures, resolves and writes nothing, so the
// hooks behave exactly as before. The flag is read from this checkout's overlay, the one the launcher reads.
import { join } from "node:path";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";
import { HOOK_TIMES_FILE, hookTimeLine } from "./hook-time-file.js";

/** The flag that routes the hooks through the resident server, and turns their timing on. */
export const HOOK_SERVER_FLAG = "hook-server";

/** A hook's name in the file: its name, and its operand after a colon when it has one. */
export function hookTimeName(
  name: string,
  operand: string | undefined,
): string {
  return operand === undefined ? name : `${name}:${operand}`;
}

/** File-system refusals a timing expects (no state dir, no permission, a read-only disk), skipped quietly. */
const EXPECTED_FS_CODES: readonly string[] = ["ENOENT", "EACCES", "EROFS"];

/** The file-system code `error` carries (ENOSPC, EACCES and the like), when it carries one. */
function fsCodeOf(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : undefined;
}

/** The session the host's payload names, when it names one. */
function sessionOf(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }
  const session = (payload as { session_id?: unknown }).session_id;
  return typeof session === "string" && session !== "" ? session : undefined;
}

/**
 * Records the CPU one hook run used, read from `meter`, while hook-server is on. Best effort: an
 * expected file-system refusal (ENOENT, EACCES, EROFS) from the flag read or the append is skipped
 * quietly; any other failure is named in one stderr line, with a hint to check .kore/state only when
 * it carries a file-system code. Neither throws, so the hook's verdict and exit code never depend on it.
 */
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
