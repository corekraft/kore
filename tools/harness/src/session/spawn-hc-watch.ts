import type { CliDeps } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";

export const LEDGER_WATCH = "ledger-watch";

export interface WatchPlace {
  bundle: string;
  main: string;
  parent: string;
}

export async function startLedgerWatch(
  deps: Pick<CliDeps, "stderr">,
  terminals: Terminals,
  place: WatchPlace,
): Promise<void> {
  const started = await terminals.run({
    argv: ["node", place.bundle, "ledger", "watch"],
    name: LEDGER_WATCH,
    cwd: place.main,
    parent: place.parent,
    outliveParent: true,
  });
  if ("error" in started && started.error.kind !== "name-taken") {
    deps.stderr(`ledger watch did not start: ${hcMessage(started)}\n`);
  }
}
