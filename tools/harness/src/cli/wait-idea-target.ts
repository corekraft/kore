import { join } from "node:path";
import {
  DEFAULT_LEDGER,
  Ledger,
  firstIdeaStateChange,
  isName,
} from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";

export interface IdeaWaitTarget {
  readonly idea: string | undefined;
}

export function ideaWaits(
  names: readonly string[],
  anyIdea: boolean,
): { waits: IdeaWaitTarget[] } | { usage: string } {
  if (anyIdea && names.length > 0) {
    return {
      usage:
        "Give either --idea <name> or --any-idea, not both: --idea waits on one idea, --any-idea on any.",
    };
  }
  if (anyIdea) {
    return { waits: [{ idea: undefined }] };
  }
  const bad: string | undefined = names.find((name) => !isName(name));
  if (bad !== undefined) {
    return {
      usage: `Invalid --idea "${String(bad)}": give an idea name, such as --idea 0007 or --idea #7.`,
    };
  }
  return { waits: names.map((idea) => ({ idea })) };
}

export type IdeaRead =
  { kind: "pending" } | { kind: "settled"; idea: string; state: string };

export async function readIdeaTarget(
  deps: CliDeps,
  target: IdeaWaitTarget,
  since: string,
): Promise<IdeaRead> {
  const main = (await mainRoot(deps)) ?? (await deps.root());
  const ledger = new Ledger(
    deps.fs,
    deps.clock,
    deps.ids,
    join(main, DEFAULT_LEDGER),
  );
  const listed = await ledger.list({});
  const change = firstIdeaStateChange(listed.events, since, target.idea);
  return change === undefined
    ? { kind: "pending" }
    : { kind: "settled", idea: change.idea, state: change.state };
}
