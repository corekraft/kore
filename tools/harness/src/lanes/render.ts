// The one-line text form of a planned bd write: what `lanes sync --dry-run`
// prints and what a failed write names. Pure, so the dry run and the applied
// run print the same lines.

import { LanesError } from "./lanes-error.js";
import type { BdWrite } from "./plan.js";

export function describeWrite(write: BdWrite): string {
  switch (write.op) {
    case "create":
      return `create ${write.id} P${write.priority} ${JSON.stringify(write.title)} labels=${write.labels.join(",")}`;
    case "blocks":
      return `dep ${write.blocked} on ${write.blocker}`;
    case "close":
      return `close ${write.id} (${write.reason})`;
    default:
      throw new LanesError(`unknown planned write: ${JSON.stringify(write)}`);
  }
}
