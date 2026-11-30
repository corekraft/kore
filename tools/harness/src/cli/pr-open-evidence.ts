import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { writeEvidenceFor } from "./pr-evidence-command.js";

/** The PR number at the end of the URL gh printed when it opened the pull request, or undefined. */
function numberOf(url: string): number | undefined {
  const match = /\/pull\/(\d+)\/?$/.exec(url);
  return match === null ? undefined : Number(match[1]);
}

/**
 * Runs pr evidence for the pull request pr open has just created, with the --run commands it was
 * given (ADR 0195). The PR is already open and pushed, so nothing is undone: a refusal, a missing
 * --run or a failing command comes back as a warning for the caller to report, never a failure.
 * Only an error the evidence domain does not expect is rethrown. Returns no warnings when every
 * command exits 0.
 */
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
