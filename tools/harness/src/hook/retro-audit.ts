import {
  GuardrailError,
  auditRuleNames,
  readInventory,
} from "../guardrail/index.js";
import { CommandError, type CliDeps } from "../runtime/index.js";
import {
  ghFollowUpsReader,
  type UpstreamFigures,
} from "./retro-audit-upstream.js";
import {
  ghPrReader,
  windowFigures,
  type WindowFigures,
} from "./retro-audit-window.js";
import { ledgerEvents } from "./retro-ledger.js";
import { windowStart } from "./retro-marker.js";

export async function auditRules(
  deps: CliDeps,
  root: string,
): Promise<string[]> {
  try {
    return auditRuleNames(
      await readInventory((p) => deps.fs.readFile(p), root),
    );
  } catch (error) {
    if (error instanceof GuardrailError) {
      throw new CommandError(error.message);
    }
    throw error;
  }
}

export async function auditWindow(
  deps: CliDeps,
  root: string,
  since: string | undefined,
): Promise<(WindowFigures | UpstreamFigures)[]> {
  const events = (await ledgerEvents(deps)) ?? [];
  const note = (line: string) => deps.stderr(`${line}\n`);
  return windowFigures(
    events,
    windowStart(since),
    ghPrReader(deps.runner, root, note),
    {
      readFollowUps: ghFollowUpsReader(deps.runner, root, note),
      now: deps.clock.now().getTime(),
    },
  );
}
