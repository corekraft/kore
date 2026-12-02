import type { Runner } from "../runtime/index.js";
import { LanesError } from "./lanes-error.js";
import type { BdWrite } from "./plan.js";
import { describeWrite } from "./render.js";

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
      return ["close", write.id, `--reason=${write.reason}`, "--force"];
    default:
      throw new Error(`unknown planned write: ${JSON.stringify(write)}`);
  }
}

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
