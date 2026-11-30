// `lanes sync`'s applier: sends each planned write to bd through the injected
// runner, in order. A write that fails stops the run and names the item and
// bd's error. Every argument is its own argv element, so no text is ever
// split or shell-parsed.

import type { Runner } from "../runtime/index.js";
import { LanesError } from "./lanes-error.js";
import type { BdWrite } from "./plan.js";
import { describeWrite } from "./render.js";

/** The bd command and arguments for one planned write. */
export function bdArgs(write: BdWrite): string[] {
  switch (write.op) {
    case "create":
      return [
        "create",
        `--id=${write.id}`,
        `--title=${write.title}`,
        `--priority=${write.priority}`,
        `--labels=${write.labels.join(",")}`,
        `--external-ref=${write.externalRef}`,
        `--description=${write.description}`,
        "--silent",
      ];
    case "blocks":
      return ["dep", "add", write.blocked, write.blocker];
    case "close":
      // GitHub closed the item, so the close lands even while bd's mirror still
      // has open blockers; bd refuses that close without --force.
      return ["close", write.id, `--reason=${write.reason}`, "--force"];
    default:
      throw new Error(`unknown planned write: ${JSON.stringify(write)}`);
  }
}

/**
 * Runs the writes through bd, one at a time, in the checkout's root, against
 * the named database: `--db` is on every call, so bd never picks one itself.
 * `onApplied` is called after each write lands. A failed write throws, naming
 * the item, the database and bd's error; the writes before it stay applied, and
 * a rerun is safe because the planner only adds what bd lacks and closes what
 * is still open.
 */
export async function applyWrites(
  runner: Runner,
  root: string,
  database: string,
  writes: readonly BdWrite[],
  onApplied: (write: BdWrite) => void = () => undefined,
): Promise<void> {
  for (const write of writes) {
    const args = bdArgs(write);
    const done = await runner.run("bd", ["--db", database, ...args], {
      cwd: root,
    });
    if (done.code !== 0) {
      throw new LanesError(
        `lanes sync stopped at ${describeWrite(write)} in bd database ${database}: bd ${args[0]} failed: ${done.stderr.trim() || "no output"}. The writes before it stayed applied; fix the cause and rerun, since sync only adds and closes.`,
      );
    }
    onApplied(write);
  }
}
