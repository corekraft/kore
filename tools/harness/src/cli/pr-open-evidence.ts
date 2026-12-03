import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { writeEvidenceFor } from "./pr-evidence-command.js";

function numberOf(url: string): number | undefined {
  const match = /\/pull\/(\d+)\/?$/.exec(url);
  return match === null ? undefined : Number(match[1]);
}

export async function evidenceAfterOpen(
  context: CommandContext,
  url: string,
  commands: readonly string[],
): Promise<string[]> {
  const pr = numberOf(url);
  if (pr === undefined) {
    return [
      `pr evidence was not run: gh printed no PR number in "${url}". Run harness pr evidence <pr> --run <command>... --diagram <file> --test '<command>'... by hand, with the --diagram and --test its profile needs.`,
    ];
  }
  try {
    const result = await writeEvidenceFor(context, pr, commands);
    const failures = result.runs.filter((run) => run.code !== 0).length;
    return failures === 0
      ? []
      : [
          `${failures} of ${result.runs.length} command(s) exited non-zero, so the kore/evidence status is failure. Fix them, then rerun harness pr evidence ${pr} --run <command>... --diagram <file> --test '<command>'... with the --diagram and --test its profile needs.`,
        ];
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return [`pr evidence did not write the Evidence section: ${error.message}`];
  }
}
