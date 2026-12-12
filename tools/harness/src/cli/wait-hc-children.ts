import type { CliDeps } from "../runtime/index.js";
import { pollPause, type Pause } from "./wait-pause.js";

export { pollPause, type Pause } from "./wait-pause.js";

interface Place {
  root: string;
  repo: string;
}

export async function withPause(
  deps: Pick<CliDeps, "clock">,
  _targets: { prs: readonly number[]; ideas: number },
  _place: Place,
  run: (pause: Pause) => Promise<number>,
): Promise<number> {
  return await run(pollPause(deps.clock));
}
