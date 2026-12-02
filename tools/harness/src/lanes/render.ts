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
      throw new Error(`unknown planned write: ${JSON.stringify(write)}`);
  }
}
