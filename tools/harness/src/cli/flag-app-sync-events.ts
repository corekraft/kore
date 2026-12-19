import { recordStageChanged, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flagAppClient } from "./flag-app-client.js";
import {
  connectionOf,
  FAILED,
  optionOf,
  printRefusal,
  settingProblem,
} from "./flag-app-support.js";
import { openLedger } from "./ledger-commands.js";

const SYNC_USAGE =
  "Run `harness flag app sync-events --app <app> --flag <flag>`.";
const STAGE_CHANGED = "flag.stage-changed";
const STAGE_KINDS: readonly string[] = [
  "advance",
  "return",
  "retry",
  "restore",
  "undo",
];
const NO_LIST =
  "The flag service answered the history without a list of changes, so no flag.stage-changed event is written. Check the history call of the flag service, then run the command again.";

type ChangeIds = { ids: string[] } | { problem: string };

export async function runSyncEvents(context: CommandContext): Promise<number> {
  const { deps } = context;
  const target = targetOf(context);
  if ("problem" in target) {
    deps.stderr(`${target.problem}\n`);
    return FAILED;
  }
  const problem = settingProblem(deps.env);
  if (problem !== undefined) {
    deps.stderr(`${problem}\n`);
    return FAILED;
  }
  const outcome = await flagAppClient(connectionOf(deps.env)).history(
    target.app,
    target.flag,
  );
  if (!outcome.ok) {
    return printRefusal(context, outcome.refusal);
  }
  const changes = changeIdsOf(outcome.body);
  if ("problem" in changes) {
    deps.stderr(`${changes.problem}\n`);
    return FAILED;
  }
  const opened = await openLedger(context);
  if ("error" in opened) {
    deps.stderr(
      `No ledger opened, so no flag.stage-changed event is written. ${opened.error}\n`,
    );
    return FAILED;
  }
  return writeMissing(context, opened.ledger, changes.ids);
}

function targetOf(
  context: CommandContext,
): { app: string; flag: string } | { problem: string } {
  const app = optionOf(context, "app");
  if (app === undefined) {
    return { problem: `Missing --app. ${SYNC_USAGE}` };
  }
  const flag = optionOf(context, "flag");
  if (flag === undefined) {
    return { problem: `Missing --flag. ${SYNC_USAGE}` };
  }
  return { app, flag };
}

async function writeMissing(
  context: CommandContext,
  ledger: Ledger,
  ids: string[],
): Promise<number> {
  const { deps } = context;
  const known = new Set(
    (await ledger.listOfKind(STAGE_CHANGED)).map((event) => event.label),
  );
  const counts = { written: 0, present: 0 };
  for (const id of ids) {
    if (known.has(id)) {
      counts.present += 1;
      continue;
    }
    const result = await recordStageChanged(ledger, id);
    if (!result.ok) {
      deps.stderr(
        `The ledger refused the flag.stage-changed event for change_id ${id}. ${result.message} The events written before it stay. Run the command again after you fix the cause.\n`,
      );
      return FAILED;
    }
    known.add(id);
    counts.written += 1;
  }
  deps.stdout(`${JSON.stringify(counts)}\n`);
  return 0;
}

function changeIdsOf(body: unknown): ChangeIds {
  if (!Array.isArray(body)) {
    return { problem: NO_LIST };
  }
  const ids: string[] = [];
  for (const row of body as unknown[]) {
    const fields = isRecord(row) ? row : undefined;
    const kind = fields?.["kind"];
    if (fields === undefined || typeof kind !== "string") {
      return { problem: NO_LIST };
    }
    if (!STAGE_KINDS.includes(kind)) {
      continue;
    }
    const id = fields["change_id"];
    if (!isPositiveWholeNumber(id)) {
      return { problem: noChangeIdOf(kind) };
    }
    ids.push(String(id));
  }
  return { ids };
}

function noChangeIdOf(kind: string): string {
  return `A ${kind} row of the history has no positive whole change_id, so no flag.stage-changed event is written. Check the history call of the flag service, then run the command again.`;
}

function isPositiveWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
