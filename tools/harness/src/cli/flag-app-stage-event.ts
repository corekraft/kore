import { recordStageChanged } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openLedger } from "./ledger-commands.js";

const WRITTEN = 0;
const FAILED = 1;
const SYNC_HINT =
  "Run `harness flag app sync-events --app <app> --flag <flag>` to write it later.";

export async function recordStageEvent(
  context: CommandContext,
  answer: unknown,
): Promise<number> {
  const changeId = changeIdOf(answer);
  if (changeId === undefined) {
    context.deps.stderr(
      "The flag service answer has no positive whole change_id, so no flag.stage-changed event is written. Check that the flag service sends a change_id in its answer.\n",
    );
    return FAILED;
  }
  const opened = await openLedger(context);
  if ("error" in opened) {
    context.deps.stderr(
      `The flag service saved the change with change_id ${changeId}. The flag.stage-changed event is not written. No ledger opened: ${opened.error} ${SYNC_HINT}\n`,
    );
    return FAILED;
  }
  const result = await recordStageChanged(opened.ledger, String(changeId));
  if (!result.ok) {
    context.deps.stderr(
      `The flag service saved the change with change_id ${changeId}. The flag.stage-changed event is not written. The ledger refused the write: ${result.message} ${SYNC_HINT}\n`,
    );
    return FAILED;
  }
  return WRITTEN;
}

function changeIdOf(answer: unknown): number | undefined {
  if (typeof answer !== "object" || answer === null) {
    return undefined;
  }
  const id = (answer as Record<string, unknown>)["change_id"];
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0
    ? id
    : undefined;
}
