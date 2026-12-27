import { noTestLine, noTestsIn } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceInCiOn } from "./evidence-in-ci-flag.js";
import { refuseBlocked, writeEvidenceFor } from "./pr-evidence-command.js";
import { onActionsWhenOn } from "./pr-evidence-route.js";

function numberOf(url: string): number | undefined {
  const match = /\/pull\/(\d+)\/?$/.exec(url);
  return match === null ? undefined : Number(match[1]);
}

function runLineOnStderr(context: CommandContext): CommandContext {
  return {
    ...context,
    json: false,
    deps: {
      ...context.deps,
      stdout: (text: string) => context.deps.stderr(text),
    },
  };
}

function workflowFailure(pr: number): string {
  return `The evidence workflow run for this pull request did not succeed, so its Evidence section may name a failing command or none. Read its log with the gh run view command printed above, fix it, then rerun harness pr evidence ${pr} --run <command>... --diagram <file> --test '<command>'... with the --diagram and --test its profile needs. A fork head is refused by the workflow, so for a fork head run harness pr evidence ${pr} --args-json '["--run","<command>","--test","<command>","--diagram","<Mermaid text>"]' on this host instead, where a --diagram value is Mermaid text, not a file.`;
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
    const routed = (await evidenceInCiOn(context))
      ? await onActionsWhenOn(
          runLineOnStderr(context),
          pr,
          { commands, tests: [] },
          () => refuseBlocked(context, commands, []),
        )
      : undefined;
    if (routed !== undefined) {
      return routed === 0 ? [] : [workflowFailure(pr)];
    }
    const result = await writeEvidenceFor(context, pr, commands);
    const failures = result.runs.filter((run) => run.code !== 0).length;
    const empty = noTestsIn(result.runs).map((why) =>
      noTestLine(why, result.noTestFails),
    );
    return failures === 0
      ? empty
      : [
          `${failures} of ${result.runs.length} command(s) exited non-zero, so the kore/evidence status is failure. Fix them, then rerun harness pr evidence ${pr} --run <command>... --diagram <file> --test '<command>'... with the --diagram and --test its profile needs.`,
          ...empty,
        ];
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return [`pr evidence did not write the Evidence section: ${error.message}`];
  }
}
